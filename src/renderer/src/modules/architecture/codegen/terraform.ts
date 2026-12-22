import type { Drawing } from '../../../../../shared/diagram'
import { block, list, object, policy, render, resource, text, type Block } from './hcl'
import { envName, listNames, partsOf, type Generated, type Part } from './parts'
import {
  apiRoutes,
  balancerTargets,
  bucketEvents,
  bucketPolicy,
  distribution,
  eventLink,
  isApiTarget,
  isBalancerTarget,
  isCompute,
  isOrigin,
  queuePolicy
} from './terraform-links'
import {
  ACCESS,
  BUILDERS,
  CONTAINERS,
  MANAGED_SECRET,
  portOf,
  securityGroup,
  type Setting
} from './terraform-services'

const DATABASES = new Set(['rds', 'aurora', 'documentdb', 'elasticache'])
const BALANCERS = new Set(['alb', 'nlb'])
/** Consumir estas filas é papel do programa quando ele não é uma função Lambda */
const CONSUME: Record<string, string[]> = {
  sqs: ['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:GetQueueAttributes'],
  kinesis: [
    'DescribeStream',
    'DescribeStreamSummary',
    'GetRecords',
    'GetShardIterator',
    'ListShards'
  ].map((action) => `kinesis:${action}`),
  dynamodb: ['DescribeStream', 'GetRecords', 'GetShardIterator', 'ListStreams'].map(
    (action) => `dynamodb:${action}`
  )
}

const consumeArn = (part: Part): string =>
  part.service === 'dynamodb'
    ? `aws_dynamodb_table.${part.name}.stream_arn`
    : ACCESS[part.service!].resources!(part.name)[0]

function subnets(name: string, offset: number, isPublic: boolean): Block {
  return resource(
    'aws_subnet',
    name,
    ['count', '2'],
    ['vpc_id', 'aws_vpc.principal.id'],
    ['cidr_block', `cidrsubnet(aws_vpc.principal.cidr_block, 8, count.index + ${offset})`],
    ['availability_zone', 'data.aws_availability_zones.disponiveis.names[count.index]'],
    ...(isPublic ? ([['map_public_ip_on_launch', 'true']] as [string, string][]) : []),
    ['tags', `{ Name = "\${var.projeto}-${name}-\${count.index + 1}" }`]
  )
}

const routes = (name: string, gateway: [string, string]): Block[] => [
  resource(
    'aws_route_table',
    name,
    ['vpc_id', 'aws_vpc.principal.id'],
    block('route', ['cidr_block', '"0.0.0.0/0"'], gateway)
  ),
  resource(
    'aws_route_table_association',
    name,
    ['count', '2'],
    ['subnet_id', `aws_subnet.${name}[count.index].id`],
    ['route_table_id', `aws_route_table.${name}.id`]
  )
]

/** Duas zonas, cada uma com uma sub-rede pública e uma privada. */
function network(withNat: boolean): Block[] {
  return [
    block('data "aws_availability_zones" "disponiveis"', ['state', '"available"']),
    resource(
      'aws_vpc',
      'principal',
      ['cidr_block', '"10.0.0.0/16"'],
      ['enable_dns_hostnames', 'true'],
      ['tags', '{ Name = var.projeto }']
    ),
    resource('aws_internet_gateway', 'principal', ['vpc_id', 'aws_vpc.principal.id']),
    subnets('publica', 0, true),
    subnets('privada', 10, false),
    ...routes('publica', ['gateway_id', 'aws_internet_gateway.principal.id']),
    ...(withNat
      ? [
          resource('aws_eip', 'nat', ['domain', '"vpc"']),
          resource(
            'aws_nat_gateway',
            'principal',
            ['allocation_id', 'aws_eip.nat.id'],
            ['subnet_id', 'aws_subnet.publica[0].id'],
            ['depends_on', '[aws_internet_gateway.principal]']
          ),
          ...routes('privada', ['nat_gateway_id', 'aws_nat_gateway.principal.id'])
        ]
      : [])
  ]
}

const comment = (value: string): string => value.replace(/\s+/g, ' ').trim()

/** Infraestrutura da AWS com as peças do desenho e as ligações que têm um jeito comum de fazer. */
export function toTerraform(drawing: Drawing, title: string): Generated {
  const parts = partsOf(drawing, '_')
  const byId = new Map(parts.map((part) => [part.node.id, part]))
  const groups = new Map(
    drawing.nodes.filter((node) => node.kind === 'group').map((node) => [node.id, node])
  )
  const cdn = parts.filter((part) => part.service === 'cloudfront')
  const known = (part: Part): boolean =>
    part.service !== undefined && (part.service in BUILDERS || part.service === 'cloudfront')
  // Duas linhas entre as mesmas peças são a mesma ligação
  const pairs = new Map<string, [Part, Part]>()
  for (const edge of drawing.edges) {
    const [from, to] = [byId.get(edge.from), byId.get(edge.to)]
    if (from && to && from !== to) pairs.set(`${from.name} ${to.name}`, [from, to])
  }
  const links = [...pairs.values()]
  const targetsOf = (part: Part): Part[] =>
    links.filter(([from]) => from === part).map(([, to]) => to)
  const sourcesOf = (part: Part): Part[] =>
    links.filter(([, to]) => to === part).map(([from]) => from)

  const networked = (part: Part): boolean =>
    DATABASES.has(part.service ?? '') ||
    BALANCERS.has(part.service ?? '') ||
    CONTAINERS.has(part.service ?? '') ||
    part.service === 'ec2' ||
    // A função só entra na rede quando fala com um banco que está nela
    (part.service === 'lambda' && targetsOf(part).some((to) => DATABASES.has(to.service ?? '')))
  const isPublic = (part: Part): boolean => {
    const seen = new Set<string>()
    for (let id = part.node.parent; id && !seen.has(id); id = groups.get(id)?.parent) {
      seen.add(id)
      if (groups.get(id)?.group === 'public-subnet') return true
    }
    return false
  }

  const balancedBy = new Map<Part, Part>()
  for (const [from, to] of links) {
    if (BALANCERS.has(from.service ?? '') && isBalancerTarget(from, to) && !balancedBy.has(to)) {
      balancedBy.set(to, from)
    }
  }
  const reads = (part: Part): Part[] =>
    sourcesOf(part).filter((from) => isCompute(part) && (from.service ?? '') in CONSUME)
  const setting: Setting = {
    networked,
    isPublic,
    balanced: (part) => balancedBy.has(part),
    streamed: (part) => targetsOf(part).some(isCompute),
    environment: (part) => {
      const used = [
        ...targetsOf(part),
        // A função Lambda recebe a mensagem pronta e não precisa do endereço da fila
        ...(part.service === 'lambda' ? [] : reads(part))
      ].filter((other) => (other.service ?? '') in ACCESS)
      return [...new Set(used)].flatMap((other): [string, string][] => {
        const { suffix, value } = ACCESS[other.service!]
        const secret = MANAGED_SECRET[other.service!]
        const name = envName(other.name)
        return [
          [`${name}_${suffix}`, value(other.name)],
          ...(secret ? ([[`${name}_SECRET_ARN`, secret(other.name)]] as [string, string][]) : [])
        ]
      })
    }
  }

  const permissions = (part: Part): Block[] => {
    const statement = (actions: string[], resources: string[]): [string, string][] => [
      ['Effect', '"Allow"'],
      ['Action', list(actions.map(text))],
      ['Resource', list(resources)]
    ]
    const statements = [
      ...targetsOf(part).flatMap((to) => {
        const access = ACCESS[to.service ?? '']
        const secret = MANAGED_SECRET[to.service ?? '']
        if (access?.actions) return [statement(access.actions, access.resources!(to.name))]
        return secret ? [statement(['secretsmanager:GetSecretValue'], [secret(to.name)])] : []
      }),
      ...reads(part).map((from) => statement(CONSUME[from.service!], [consumeArn(from)]))
    ]
    if (statements.length === 0) return []
    return [
      resource(
        'aws_iam_role_policy',
        part.name,
        ['role', `aws_iam_role.${part.name}.id`],
        ['policy', policy(statements)]
      )
    ]
  }

  const linked = new Set<string>()
  const mark = (from: Part, to: Part): void => void linked.add(`${from.name} ${to.name}`)

  /** Grupo de segurança que só aceita quem está ligado à peça. */
  const firewall = (part: Part): Block[] => {
    const port = portOf(part)
    const open = BALANCERS.has(part.service!)
    const rule = (name: string, first: number, last: number, source: [string, string]): Block =>
      resource(
        'aws_vpc_security_group_ingress_rule',
        name,
        ['security_group_id', securityGroup(part)],
        ['ip_protocol', '"tcp"'],
        ['from_port', String(first)],
        ['to_port', String(last)],
        source
      )
    // Cada destino a mais de um balanceador de rede escuta em uma porta própria
    const extra =
      part.service === 'nlb'
        ? Math.max(0, [...balancedBy.values()].filter((item) => item === part).length - 1)
        : 0
    return [
      resource(
        'aws_security_group',
        part.name,
        ['vpc_id', 'aws_vpc.principal.id'],
        ['tags', `{ Name = "\${var.projeto}-${part.name.replaceAll('_', '-')}" }`]
      ),
      ...(open ? [rule(part.name, port, port + extra, ['cidr_ipv4', '"0.0.0.0/0"'])] : []),
      ...(open || part.service === 'lambda'
        ? []
        : sourcesOf(part)
            .filter((from) => known(from) && networked(from) && !DATABASES.has(from.service!))
            .map((from) => {
              mark(from, part)
              return rule(`${part.name}_${from.name}`, port, port, [
                'referenced_security_group_id',
                securityGroup(from)
              ])
            })),
      ...(DATABASES.has(part.service!)
        ? []
        : [
            resource(
              'aws_vpc_security_group_egress_rule',
              part.name,
              ['security_group_id', securityGroup(part)],
              ['ip_protocol', '"-1"'],
              ['cidr_ipv4', '"0.0.0.0/0"']
            )
          ])
    ]
  }

  const connect = (part: Part): Block[] => {
    const targets = targetsOf(part)
    const blocks: Block[] = []
    if (part.service === 'api-gateway') {
      const reached = targets.filter(isApiTarget)
      reached.forEach((to) => mark(part, to))
      blocks.push(...apiRoutes(part, reached))
    }
    if (BALANCERS.has(part.service!)) {
      const reached = targets.filter((to) => balancedBy.get(to) === part)
      reached.forEach((to) => mark(part, to))
      blocks.push(...balancerTargets(part, reached))
    }
    if (part.service === 's3') {
      const functions = targets.filter((to) => to.service === 'lambda')
      functions.forEach((to) => mark(part, to))
      blocks.push(...bucketEvents(part, functions))
      const readers = sourcesOf(part).filter((from) => from.service === 'cloudfront')
      if (readers.length > 0) blocks.push(bucketPolicy(part, readers))
    }
    for (const to of targets) {
      const event = eventLink(part, to)
      if (event) {
        mark(part, to)
        blocks.push(...event)
      }
    }
    if (part.service === 'sqs') {
      const senders = sourcesOf(part).filter((from) =>
        ['sns', 'eventbridge'].includes(from.service ?? '')
      )
      if (senders.length > 0) blocks.push(queuePolicy(part, senders))
    }
    if (isCompute(part)) {
      targets.filter((to) => ACCESS[to.service ?? '']?.actions).forEach((to) => mark(part, to))
      reads(part).forEach((from) => mark(from, part))
      blocks.push(...permissions(part))
    }
    return blocks
  }

  const built = parts.filter((part) => (part.service ?? '') in BUILDERS)
  const inNetwork = built.filter(networked)
  const containers = built.filter((part) => CONTAINERS.has(part.service!))
  const machines = built.filter((part) => part.service === 'ec2')
  const drawsNetwork =
    inNetwork.length > 0 ||
    parts.some((part) => part.service === 'vpc') ||
    [...groups.values()].some((group) =>
      ['vpc', 'public-subnet', 'private-subnet'].includes(group.group ?? '')
    )
  // Só o que roda na sub-rede privada precisa sair para a internet por um NAT
  const withNat = inNetwork.some(
    (part) => isCompute(part) && !(part.service === 'ec2' && isPublic(part))
  )

  const sections = built.map((part) => ({
    part,
    blocks: [
      ...BUILDERS[part.service!](part, setting),
      ...(networked(part) ? firewall(part) : []),
      ...connect(part)
    ]
  }))
  const served: Part[] = []
  for (const part of cdn) {
    const origins = targetsOf(part).filter(isOrigin)
    if (origins.length === 0) continue
    served.push(part)
    origins.forEach((to) => mark(part, to))
    sections.push({ part, blocks: distribution(part, origins) })
  }
  const orphanCdn = cdn.filter((part) => !served.includes(part))

  const region =
    [...groups.values()]
      .map((group) => /\b[a-z]{2}(-[a-z]+)+-\d\b/.exec(group.label.toLowerCase())?.[0])
      .find(Boolean) ?? 'sa-east-1'
  const project = partsOf(
    { nodes: [{ id: 'p', label: title, kind: 'service', x: 0, y: 0 }], edges: [] },
    '-'
  )[0]
    .name.slice(0, 20)
    .replace(/-$/, '')

  const main: Block[] = [
    block(
      'terraform',
      ['required_version', '">= 1.9"'],
      block('required_providers', [
        'aws',
        object([
          ['source', '"hashicorp/aws"'],
          ['version', '"~> 6.0"']
        ])
      ])
    ),
    block(
      'provider "aws"',
      ['region', 'var.regiao'],
      block('default_tags', ['tags', '{ Projeto = var.projeto }'])
    )
  ]
  const shared: Block[] = [
    ...(containers.length > 0
      ? [resource('aws_ecs_cluster', 'principal', ['name', 'var.projeto'])]
      : []),
    ...(machines.length > 0
      ? [
          block('data "aws_ssm_parameter" "amazon_linux"', [
            'name',
            '"/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"'
          ])
        ]
      : []),
    ...(served.length > 0
      ? [
          block('data "aws_cloudfront_cache_policy" "arquivos"', [
            'name',
            '"Managed-CachingOptimized"'
          ]),
          block('data "aws_cloudfront_cache_policy" "sem_cache"', [
            'name',
            '"Managed-CachingDisabled"'
          ]),
          block('data "aws_cloudfront_origin_request_policy" "tudo"', [
            'name',
            '"Managed-AllViewerExceptHostHeader"'
          ])
        ]
      : [])
  ]
  const variables: Block[] = [
    block(
      'variable "projeto"',
      ['description', '"Começo do nome de tudo o que for criado"'],
      ['type', 'string'],
      ['default', text(project)]
    ),
    block('variable "regiao"', ['type', 'string'], ['default', text(region)]),
    ...containers.map((part) =>
      block(
        `variable "imagem_${part.name}"`,
        ['description', text(`Imagem do container "${comment(part.node.label)}"`)],
        ['type', 'string']
      )
    )
  ]

  const join = (blocks: Block[]): string => blocks.map((item) => render(item)).join('\n\n')
  const services = [
    ...(shared.length > 0 ? [join(shared)] : []),
    ...sections.map(({ part, blocks }) => `# ${comment(part.node.label)}\n\n${join(blocks)}`)
  ].join('\n\n')

  const skipped = parts.filter(
    (part) =>
      (!known(part) &&
        part.node.kind !== 'client' &&
        !['vpc', 'iam'].includes(part.service ?? '')) ||
      orphanCdn.includes(part)
  )
  const missing = links.filter(
    ([from, to]) =>
      known(from) &&
      known(to) &&
      !linked.has(`${from.name} ${to.name}`) &&
      !orphanCdn.includes(from)
  )
  const functions = built.filter((part) => part.service === 'lambda')
  const notes = [
    withNat &&
      'O NAT Gateway cobra por hora e por dado, mesmo parado. Confira o preço da região antes de aplicar.',
    built.some((part) => BALANCERS.has(part.service!)) &&
      'O balanceador recebe só HTTP. Antes de publicar, crie um certificado e troque a entrada para HTTPS.',
    built.some((part) => MANAGED_SECRET[part.service!]) &&
      'A AWS cria a senha do banco e a guarda no Secrets Manager. O programa lê o usuário e a senha de lá.',
    functions.length > 0 &&
      `Coloque o código de cada função em build: ${functions.map((part) => `${part.name}.zip`).join(', ')}.`,
    containers.length > 0 &&
      `Informe a imagem de cada container: ${containers.map((part) => `imagem_${part.name}`).join(', ')}.`,
    skipped.length > 0 && `Ficaram de fora e precisam ser feitos à mão: ${listNames(skipped)}.`,
    missing.length > 0 &&
      `Ligações para fazer à mão: ${missing.map(([from, to]) => `${from.node.label} → ${to.node.label}`).join('; ')}.`
  ].filter((note) => note !== false)

  const file = (name: string, content: string): { name: string; content: string } => ({
    name,
    content: `${content}\n`
  })
  return {
    files: [
      file(
        'main.tf',
        `# ${comment(title)}\n# Gerado pelo DevForge a partir do diagrama. Revise com "terraform plan" antes de aplicar.\n\n${join(main)}`
      ),
      file('variables.tf', join(variables)),
      ...(drawsNetwork ? [file('network.tf', join(network(withNat)))] : []),
      ...(services ? [file('services.tf', services)] : [])
    ],
    notes
  }
}
