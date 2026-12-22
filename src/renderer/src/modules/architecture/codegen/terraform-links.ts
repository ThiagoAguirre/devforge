import { block, list, policy, resource, text, type Block } from './hcl'
import type { Part } from './parts'
import { COMPUTE, CONTAINERS } from './terraform-services'

const mapping = (queue: Part, consumer: Part, arn: string, from?: string): Block =>
  resource(
    'aws_lambda_event_source_mapping',
    `${queue.name}_${consumer.name}`,
    ['event_source_arn', arn],
    ['function_name', `aws_lambda_function.${consumer.name}.arn`],
    ...(from ? ([['starting_position', text(from)]] as [string, string][]) : [])
  )

const permission = (source: Part, target: Part, principal: string, arn: string): Block =>
  resource(
    'aws_lambda_permission',
    `${source.name}_${target.name}`,
    ['action', '"lambda:InvokeFunction"'],
    ['function_name', `aws_lambda_function.${target.name}.function_name`],
    ['principal', text(principal)],
    ['source_arn', arn]
  )

/** Deixa outro serviço da AWS pôr mensagens na fila. Uma fila tem só uma política. */
export function queuePolicy(queue: Part, sources: Part[]): Block {
  const statements = sources.map((source): [string, string][] => {
    const [principal, arn] =
      source.service === 'sns'
        ? ['sns.amazonaws.com', `aws_sns_topic.${source.name}.arn`]
        : ['events.amazonaws.com', `aws_cloudwatch_event_rule.${source.name}_${queue.name}.arn`]
    return [
      ['Effect', '"Allow"'],
      ['Action', '"sqs:SendMessage"'],
      ['Resource', `aws_sqs_queue.${queue.name}.arn`],
      ['Principal', `{ Service = "${principal}" }`],
      ['Condition', `{ ArnEquals = { "aws:SourceArn" = ${arn} } }`]
    ]
  })
  return resource(
    'aws_sqs_queue_policy',
    queue.name,
    ['queue_url', `aws_sqs_queue.${queue.name}.url`],
    ['policy', policy(statements)]
  )
}

/** Entrega de eventos entre dois serviços, ou nada quando a ligação não é desse tipo. */
export function eventLink(from: Part, to: Part): Block[] | null {
  switch (`${from.service}>${to.service}`) {
    case 'sqs>lambda':
      return [mapping(from, to, `aws_sqs_queue.${from.name}.arn`)]
    case 'kinesis>lambda':
      return [mapping(from, to, `aws_kinesis_stream.${from.name}.arn`, 'LATEST')]
    case 'dynamodb>lambda':
      return [mapping(from, to, `aws_dynamodb_table.${from.name}.stream_arn`, 'LATEST')]
    case 'sns>lambda':
    case 'sns>sqs': {
      const toQueue = to.service === 'sqs'
      const topic = `aws_sns_topic.${from.name}.arn`
      return [
        resource(
          'aws_sns_topic_subscription',
          `${from.name}_${to.name}`,
          ['topic_arn', topic],
          ['protocol', toQueue ? '"sqs"' : '"lambda"'],
          ['endpoint', `${toQueue ? 'aws_sqs_queue' : 'aws_lambda_function'}.${to.name}.arn`]
        ),
        ...(toQueue ? [] : [permission(from, to, 'sns.amazonaws.com', topic)])
      ]
    }
    case 'eventbridge>lambda':
    case 'eventbridge>sqs': {
      const rule = `${from.name}_${to.name}`
      const toQueue = to.service === 'sqs'
      return [
        resource(
          'aws_cloudwatch_event_rule',
          rule,
          ['event_bus_name', `aws_cloudwatch_event_bus.${from.name}.name`],
          // Todos os eventos da sua aplicação; troque pelo tipo que interessa
          ['event_pattern', 'jsonencode({ source = [{ prefix = var.projeto }] })']
        ),
        resource(
          'aws_cloudwatch_event_target',
          rule,
          ['rule', `aws_cloudwatch_event_rule.${rule}.name`],
          ['event_bus_name', `aws_cloudwatch_event_bus.${from.name}.name`],
          ['arn', `${toQueue ? 'aws_sqs_queue' : 'aws_lambda_function'}.${to.name}.arn`]
        ),
        ...(toQueue
          ? []
          : [permission(from, to, 'events.amazonaws.com', `aws_cloudwatch_event_rule.${rule}.arn`)])
      ]
    }
    default:
      return null
  }
}

/** Um bucket tem só uma configuração de avisos, com todas as funções nela. */
export function bucketEvents(bucket: Part, functions: Part[]): Block[] {
  if (functions.length === 0) return []
  const allowed = functions.map((part) =>
    permission(bucket, part, 's3.amazonaws.com', `aws_s3_bucket.${bucket.name}.arn`)
  )
  return [
    ...allowed,
    resource(
      'aws_s3_bucket_notification',
      bucket.name,
      ['bucket', `aws_s3_bucket.${bucket.name}.id`],
      [
        'depends_on',
        list(functions.map((part) => `aws_lambda_permission.${bucket.name}_${part.name}`))
      ],
      ...functions.map((part, i) =>
        block(
          'lambda_function',
          ['lambda_function_arn', `aws_lambda_function.${part.name}.arn`],
          ['events', '["s3:ObjectCreated:*"]'],
          // Dois avisos do mesmo tipo não podem valer para os mesmos arquivos
          ...(functions.length > 1
            ? ([['filter_prefix', text(`pasta-${i + 1}/`)]] as [string, string][])
            : [])
        )
      )
    )
  ]
}

/** Uma peça recebe tudo; quando há várias, cada uma atende um caminho com o nome dela. */
const pathOf = (part: Part): string => part.name.replaceAll('_', '-')

export const isApiTarget = (part: Part): boolean =>
  part.service === 'lambda' || part.service === 'alb'

export function apiRoutes(api: Part, targets: Part[]): Block[] {
  return targets.flatMap((target) => {
    const name = `${api.name}_${target.name}`
    const integration =
      target.service === 'lambda'
        ? ([
            ['integration_type', '"AWS_PROXY"'],
            ['integration_uri', `aws_lambda_function.${target.name}.invoke_arn`],
            ['payload_format_version', '"2.0"']
          ] as [string, string][])
        : ([
            ['integration_type', '"HTTP_PROXY"'],
            ['integration_method', '"ANY"'],
            ['integration_uri', `"http://\${aws_lb.${target.name}.dns_name}"`],
            // Sem isto, todo endereço chegaria ao balanceador como "/"
            ['request_parameters', '{ "overwrite:path" = "$request.path" }']
          ] as [string, string][])
    const route = targets.length === 1 ? '$default' : `ANY /${pathOf(target)}/{proxy+}`
    return [
      resource(
        'aws_apigatewayv2_integration',
        name,
        ['api_id', `aws_apigatewayv2_api.${api.name}.id`],
        ...integration
      ),
      resource(
        'aws_apigatewayv2_route',
        name,
        ['api_id', `aws_apigatewayv2_api.${api.name}.id`],
        ['route_key', text(route)],
        ['target', `"integrations/\${aws_apigatewayv2_integration.${name}.id}"`]
      ),
      ...(target.service === 'lambda'
        ? [
            permission(
              api,
              target,
              'apigateway.amazonaws.com',
              `"\${aws_apigatewayv2_api.${api.name}.execution_arn}/*/*"`
            )
          ]
        : [])
    ]
  })
}

export const isBalancerTarget = (balancer: Part, part: Part): boolean =>
  CONTAINERS.has(part.service!) ||
  part.service === 'ec2' ||
  (part.service === 'lambda' && balancer.service === 'alb')

/** Grupo de destino de cada peça. Uma peça com dois balanceadores fica com o primeiro. */
export function balancerTargets(balancer: Part, targets: Part[]): Block[] {
  const network = balancer.service === 'nlb'
  const groups = targets.flatMap((target): Block[] => {
    const isLambda = target.service === 'lambda'
    const arn = `aws_lb_target_group.${target.name}.arn`
    return [
      resource(
        'aws_lb_target_group',
        target.name,
        ['target_type', isLambda ? '"lambda"' : target.service === 'ec2' ? '"instance"' : '"ip"'],
        ...(isLambda
          ? []
          : ([
              ['port', '8080'],
              ['protocol', network ? '"TCP"' : '"HTTP"'],
              ['vpc_id', 'aws_vpc.principal.id']
            ] as [string, string][]))
      ),
      ...(isLambda
        ? [permission(balancer, target, 'elasticloadbalancing.amazonaws.com', arn)]
        : []),
      ...(isLambda || target.service === 'ec2'
        ? [
            resource(
              'aws_lb_target_group_attachment',
              target.name,
              ['target_group_arn', arn],
              [
                'target_id',
                isLambda
                  ? `aws_lambda_function.${target.name}.arn`
                  : `aws_instance.${target.name}.id`
              ],
              ...(isLambda
                ? ([['depends_on', `[aws_lambda_permission.${balancer.name}_${target.name}]`]] as [
                    string,
                    string
                  ][])
                : [])
            )
          ]
        : [])
    ]
  })
  const [first, ...others] = targets
  const listener = resource(
    'aws_lb_listener',
    balancer.name,
    ['load_balancer_arn', `aws_lb.${balancer.name}.arn`],
    ['port', '80'],
    ['protocol', network ? '"TCP"' : '"HTTP"'],
    first
      ? block(
          'default_action',
          ['type', '"forward"'],
          ['target_group_arn', `aws_lb_target_group.${first.name}.arn`]
        )
      : block(
          'default_action',
          ['type', '"fixed-response"'],
          block('fixed_response', ['content_type', '"text/plain"'], ['status_code', '"404"'])
        )
  )
  // Um balanceador de rede não lê o caminho: cada destino a mais ganha uma porta
  const extra = others.map((target, i) =>
    network
      ? resource(
          'aws_lb_listener',
          `${balancer.name}_${target.name}`,
          ['load_balancer_arn', `aws_lb.${balancer.name}.arn`],
          ['port', String(81 + i)],
          ['protocol', '"TCP"'],
          block(
            'default_action',
            ['type', '"forward"'],
            ['target_group_arn', `aws_lb_target_group.${target.name}.arn`]
          )
        )
      : resource(
          'aws_lb_listener_rule',
          `${balancer.name}_${target.name}`,
          ['listener_arn', `aws_lb_listener.${balancer.name}.arn`],
          block(
            'action',
            ['type', '"forward"'],
            ['target_group_arn', `aws_lb_target_group.${target.name}.arn`]
          ),
          block('condition', block('path_pattern', ['values', `["/${pathOf(target)}/*"]`]))
        )
  )
  // Sem destino, um balanceador de rede não tem o que escutar
  return network && !first ? [] : [...groups, listener, ...extra]
}

export const isOrigin = (part: Part): boolean =>
  ['s3', 'alb', 'api-gateway'].includes(part.service!)

export function distribution(part: Part, origins: Part[]): Block[] {
  const buckets = origins.filter((origin) => origin.service === 's3')
  const host = (origin: Part): string =>
    origin.service === 's3'
      ? `aws_s3_bucket.${origin.name}.bucket_regional_domain_name`
      : origin.service === 'alb'
        ? `aws_lb.${origin.name}.dns_name`
        : `replace(aws_apigatewayv2_api.${origin.name}.api_endpoint, "https://", "")`
  const behavior = (head: string, origin: Part, path?: string): Block => {
    const files = origin.service === 's3'
    const id = (name: string): string => `data.aws_cloudfront_cache_policy.${name}.id`
    return block(
      head,
      ...(path ? ([['path_pattern', text(path)]] as [string, string][]) : []),
      ['target_origin_id', text(origin.name)],
      ['viewer_protocol_policy', '"redirect-to-https"'],
      [
        'allowed_methods',
        files ? '["GET", "HEAD"]' : '["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]'
      ],
      ['cached_methods', '["GET", "HEAD"]'],
      // Respostas da API não ficam guardadas: poderiam ir para outra pessoa
      ['cache_policy_id', id(files ? 'arquivos' : 'sem_cache')],
      ...(files
        ? []
        : ([['origin_request_policy_id', 'data.aws_cloudfront_origin_request_policy.tudo.id']] as [
            string,
            string
          ][]))
    )
  }
  // O site atende o endereço principal, e a API os caminhos com o nome dela
  const [first, ...others] = [...buckets, ...origins.filter((origin) => origin.service !== 's3')]
  return [
    ...(buckets.length > 0
      ? [
          resource(
            'aws_cloudfront_origin_access_control',
            part.name,
            ['name', `"\${var.projeto}-${pathOf(part)}"`],
            ['origin_access_control_origin_type', '"s3"'],
            ['signing_behavior', '"always"'],
            ['signing_protocol', '"sigv4"']
          )
        ]
      : []),
    resource(
      'aws_cloudfront_distribution',
      part.name,
      ['enabled', 'true'],
      ...(first.service === 's3'
        ? ([['default_root_object', '"index.html"']] as [string, string][])
        : []),
      ...origins.map((origin) =>
        block(
          'origin',
          ['origin_id', text(origin.name)],
          ['domain_name', host(origin)],
          ...(origin.service === 's3'
            ? ([
                ['origin_access_control_id', `aws_cloudfront_origin_access_control.${part.name}.id`]
              ] as [string, string][])
            : [
                block(
                  'custom_origin_config',
                  ['http_port', '80'],
                  ['https_port', '443'],
                  [
                    'origin_protocol_policy',
                    origin.service === 'alb' ? '"http-only"' : '"https-only"'
                  ],
                  ['origin_ssl_protocols', '["TLSv1.2"]']
                )
              ])
        )
      ),
      behavior('default_cache_behavior', first),
      ...others.map((origin) => behavior('ordered_cache_behavior', origin, `/${pathOf(origin)}/*`)),
      block('restrictions', block('geo_restriction', ['restriction_type', '"none"'])),
      block('viewer_certificate', ['cloudfront_default_certificate', 'true'])
    )
  ]
}

/** Só as distribuições ligadas ao bucket leem os arquivos dele. */
export const bucketPolicy = (bucket: Part, distributions: Part[]): Block =>
  resource(
    'aws_s3_bucket_policy',
    bucket.name,
    ['bucket', `aws_s3_bucket.${bucket.name}.id`],
    [
      'policy',
      policy([
        [
          ['Effect', '"Allow"'],
          ['Action', '"s3:GetObject"'],
          ['Resource', `"\${aws_s3_bucket.${bucket.name}.arn}/*"`],
          ['Principal', '{ Service = "cloudfront.amazonaws.com" }'],
          [
            'Condition',
            `{ StringEquals = { "aws:SourceArn" = ${list(
              distributions.map((item) => `aws_cloudfront_distribution.${item.name}.arn`)
            )} } }`
          ]
        ]
      ])
    ]
  )

export const isCompute = (part: Part): boolean => COMPUTE.has(part.service ?? '')
