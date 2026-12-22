import type {
  DiagramNode,
  DiagramType,
  Drawing,
  Relation,
  UseCaseDetails
} from '../../../shared/diagram'
import { arrange, fromGraph } from '../modules/architecture/model/arrange'
import { arrangeUseCases } from '../modules/architecture/model/arrange-use-cases'
import { TEMPLATES } from './templates'

export interface DiagramTemplate {
  id: string
  name: string
  summary: string
  type: DiagramType
  drawing: () => Drawing
}

const RELATIONS: Record<string, Relation> = {
  '-': 'association',
  '>i>': 'include',
  '>e>': 'extend',
  '>g>': 'generalization'
}

/** Atalho: ligações como "Cliente - Pagar" ou "Pagar >i> Entrar". */
function buildUseCases(
  system: string,
  actors: string[],
  cases: Record<string, UseCaseDetails>,
  links: string[]
): Drawing {
  const names = [...actors, ...Object.keys(cases)]
  const id = (name: string): string => 'p' + names.indexOf(name.trim())
  const nodes: DiagramNode[] = [
    { id: 'sistema', label: system, kind: 'group', group: 'system', x: 0, y: 0 },
    ...actors.map((label) => ({ id: id(label), label, kind: 'actor' as const, x: 0, y: 0 })),
    ...Object.entries(cases).map(([label, details]) => ({
      id: id(label),
      label,
      kind: 'usecase' as const,
      parent: 'sistema',
      details,
      x: 0,
      y: 0
    }))
  ]
  const edges = links.map((link, i) => {
    const [, from, mark, to] = /^(.+?) (-|>[ieg]>) (.+)$/.exec(link)!
    return { id: `l${i}`, from: id(from), to: id(to), relation: RELATIONS[mark] }
  })
  return arrangeUseCases({ nodes, edges })
}

const vpc = (): Drawing => {
  const group = (
    id: string,
    label: string,
    kind: DiagramNode['group'],
    parent?: string
  ): DiagramNode => ({ id, label, kind: 'group', group: kind, parent, x: 0, y: 0 })
  const service = (
    id: string,
    label: string,
    kind: DiagramNode['kind'],
    parent?: string
  ): DiagramNode => ({
    id: id,
    label,
    kind,
    service: id,
    parent,
    x: 0,
    y: 0
  })
  const link = (from: string, to: string, label?: string): Drawing['edges'][number] => ({
    id: `${from}-${to}`,
    from,
    to,
    label
  })
  return arrange({
    nodes: [
      { id: 'web', label: 'Cliente', kind: 'client', x: 0, y: 0 },
      group('nuvem', 'AWS Cloud', 'cloud'),
      group('vpc', 'VPC', 'vpc', 'nuvem'),
      group('publica', 'Sub-rede pública', 'public-subnet', 'vpc'),
      group('privada', 'Sub-rede privada', 'private-subnet', 'vpc'),
      service('cloudfront', 'Amazon CloudFront', 'external', 'nuvem'),
      service('alb', 'AWS ALB', 'external', 'publica'),
      service('fargate', 'ECS Fargate', 'service', 'privada'),
      service('aurora', 'Amazon Aurora', 'database', 'privada'),
      service('elasticache', 'ElastiCache', 'cache', 'privada')
    ],
    edges: [
      link('web', 'cloudfront', 'HTTPS'),
      link('cloudfront', 'alb'),
      link('alb', 'fargate'),
      link('fargate', 'aurora'),
      link('fargate', 'elasticache')
    ]
  })
}

export const DIAGRAM_TEMPLATES: DiagramTemplate[] = [
  {
    id: 'aws-vpc',
    name: 'AWS · Rede com VPC',
    summary: 'Entrada pela sub-rede pública e aplicação e dados na privada.',
    type: 'aws',
    drawing: vpc
  },
  ...TEMPLATES.map(({ id, name, summary, graph }) => ({
    id,
    name,
    summary,
    type: (id.startsWith('aws-') || id === 'serverless' ? 'aws' : 'software') as DiagramType,
    drawing: () => fromGraph(graph)
  })),
  {
    id: 'usecase-shop',
    name: 'Loja virtual',
    summary: 'Busca, carrinho, pagamento e gestão de produtos.',
    type: 'usecase',
    drawing: () =>
      buildUseCases(
        'Loja virtual',
        ['Visitante', 'Cliente', 'Administrador', 'Operadora de pagamento'],
        {
          'Buscar produtos': { goal: 'Encontrar um produto pelo nome ou pela categoria.' },
          'Finalizar compra': {
            goal: 'Transformar o carrinho em um pedido pago.',
            before: 'Há pelo menos um produto no carrinho.',
            main: '1. O cliente revisa o carrinho.\n2. Escolhe a entrega.\n3. Paga.\n4. O sistema confirma o pedido.',
            alternatives: '3a. Pagamento recusado: o cliente escolhe outra forma.',
            rules: 'O preço vale no momento da confirmação.'
          },
          'Entrar na conta': { goal: 'Identificar o cliente.' },
          'Pagar pedido': { goal: 'Cobrar o valor do pedido.' },
          'Aplicar cupom': { goal: 'Dar desconto com um código válido.' },
          'Gerenciar produtos': { goal: 'Cadastrar, alterar e retirar produtos.' }
        },
        [
          'Visitante - Buscar produtos',
          'Cliente >g> Visitante',
          'Cliente - Finalizar compra',
          'Finalizar compra >i> Entrar na conta',
          'Finalizar compra >i> Pagar pedido',
          'Aplicar cupom >e> Finalizar compra',
          'Pagar pedido - Operadora de pagamento',
          'Administrador - Gerenciar produtos'
        ]
      )
  },
  {
    id: 'usecase-schedule',
    name: 'Agendamento de consultas',
    summary: 'Paciente marca, recepção confirma e profissional atende.',
    type: 'usecase',
    drawing: () =>
      buildUseCases(
        'Clínica',
        ['Paciente', 'Recepção', 'Profissional'],
        {
          'Marcar consulta': {
            goal: 'Reservar um horário livre.',
            main: '1. O paciente escolhe a especialidade.\n2. Vê os horários livres.\n3. Confirma.',
            rules: 'Um horário não pode ter dois pacientes.'
          },
          'Ver horários livres': { goal: 'Mostrar só o que pode ser marcado.' },
          'Cancelar consulta': { goal: 'Liberar o horário.' },
          'Confirmar presença': { goal: 'Saber quem vai comparecer.' },
          'Registrar atendimento': { goal: 'Guardar o que foi feito na consulta.' }
        },
        [
          'Paciente - Marcar consulta',
          'Marcar consulta >i> Ver horários livres',
          'Paciente - Cancelar consulta',
          'Recepção - Cancelar consulta',
          'Recepção - Confirmar presença',
          'Profissional - Registrar atendimento'
        ]
      )
  }
]
