import { block, object, policy, resource, rows, text, type Block } from './hcl'
import type { Part } from './parts'

/** O que os blocos de um serviço precisam saber do resto do desenho. */
export interface Setting {
  /** Peças que ficam na rede e têm um grupo de segurança */
  networked: (part: Part) => boolean
  /** Está desenhada dentro de uma sub-rede pública */
  isPublic: (part: Part) => boolean
  /** Variáveis de ambiente que apontam para as peças ligadas a esta */
  environment: (part: Part) => [string, string][]
  /** Um balanceador entrega requisições para esta peça */
  balanced: (part: Part) => boolean
  /** Uma ligação lê as mudanças desta tabela */
  streamed: (part: Part) => boolean
}

export const fullName = (part: Part): string =>
  `"\${var.projeto}-${part.name.replaceAll('_', '-')}"`

/** Alguns serviços aceitam nomes mais curtos, que não podem terminar com hífen. */
const shortName = (part: Part, size: number): string =>
  `trimsuffix(substr(${fullName(part)}, 0, ${size}), "-")`

export const securityGroup = (part: Part): string => `aws_security_group.${part.name}.id`

const PUBLIC = 'aws_subnet.publica[*].id'
const PRIVATE = 'aws_subnet.privada[*].id'

export const COMPUTE = new Set(['lambda', 'fargate', 'ecs', 'ec2'])
export const CONTAINERS = new Set(['fargate', 'ecs'])

const role = (part: Part, principal: string): Block =>
  resource('aws_iam_role', part.name, [
    'assume_role_policy',
    policy([
      [
        ['Effect', '"Allow"'],
        ['Action', '"sts:AssumeRole"'],
        ['Principal', `{ Service = "${principal}" }`]
      ]
    ])
  ])

const attach = (part: Part, name: string, managed: string, roleName = part.name): Block =>
  resource(
    'aws_iam_role_policy_attachment',
    `${part.name}_${name}`,
    ['role', `aws_iam_role.${roleName}.name`],
    ['policy_arn', `"arn:aws:iam::aws:policy/${managed}"`]
  )

function lambda(part: Part, setting: Setting): Block[] {
  const environment = setting.environment(part)
  const inside = setting.networked(part)
  const file = `"\${path.module}/build/${part.name}.zip"`
  return [
    role(part, 'lambda.amazonaws.com'),
    attach(
      part,
      'basico',
      `service-role/${inside ? 'AWSLambdaVPCAccessExecutionRole' : 'AWSLambdaBasicExecutionRole'}`
    ),
    resource(
      'aws_lambda_function',
      part.name,
      ['function_name', fullName(part)],
      ['role', `aws_iam_role.${part.name}.arn`],
      ['runtime', '"nodejs24.x"'],
      ['handler', '"index.handler"'],
      ['filename', file],
      ['source_code_hash', `try(filebase64sha256(${file}), null)`],
      ['memory_size', '256'],
      ['timeout', '30'],
      ...(environment.length > 0
        ? [block('environment', ['variables', object(environment)] as [string, string])]
        : []),
      ...(inside
        ? [
            block(
              'vpc_config',
              ['subnet_ids', PRIVATE],
              ['security_group_ids', `[${securityGroup(part)}]`]
            )
          ]
        : [])
    )
  ]
}

function container(part: Part, setting: Setting): Block[] {
  const environment = setting.environment(part)
  return [
    role(part, 'ecs-tasks.amazonaws.com'),
    role({ ...part, name: `${part.name}_execucao` }, 'ecs-tasks.amazonaws.com'),
    attach(
      part,
      'execucao',
      'service-role/AmazonECSTaskExecutionRolePolicy',
      `${part.name}_execucao`
    ),
    resource(
      'aws_cloudwatch_log_group',
      part.name,
      ['name', `"/ecs/\${var.projeto}/${part.name}"`],
      ['retention_in_days', '30']
    ),
    resource(
      'aws_ecs_task_definition',
      part.name,
      ['family', fullName(part)],
      ['requires_compatibilities', '["FARGATE"]'],
      ['network_mode', '"awsvpc"'],
      ['cpu', '256'],
      ['memory', '512'],
      ['task_role_arn', `aws_iam_role.${part.name}.arn`],
      ['execution_role_arn', `aws_iam_role.${part.name}_execucao.arn`],
      [
        'container_definitions',
        `jsonencode([${object([
          ['name', text(part.name)],
          ['image', `var.imagem_${part.name}`],
          ['essential', 'true'],
          ['portMappings', '[{ containerPort = 8080 }]'],
          [
            'environment',
            rows(
              [['PORT', '"8080"'], ...environment].map(
                ([name, value]) => `{ name = "${name}", value = ${value} }`
              )
            )
          ],
          [
            'logConfiguration',
            object([
              ['logDriver', '"awslogs"'],
              [
                'options',
                object([
                  ['awslogs-group', `aws_cloudwatch_log_group.${part.name}.name`],
                  ['awslogs-region', 'var.regiao'],
                  ['awslogs-stream-prefix', '"app"']
                ])
              ]
            ])
          ]
        ])}])`
      ]
    ),
    resource(
      'aws_ecs_service',
      part.name,
      ['name', fullName(part)],
      ['cluster', 'aws_ecs_cluster.principal.id'],
      ['task_definition', `aws_ecs_task_definition.${part.name}.arn`],
      ['desired_count', '2'],
      ['launch_type', '"FARGATE"'],
      block(
        'network_configuration',
        ['subnets', PRIVATE],
        ['security_groups', `[${securityGroup(part)}]`]
      ),
      ...(setting.balanced(part)
        ? [
            block(
              'load_balancer',
              ['target_group_arn', `aws_lb_target_group.${part.name}.arn`],
              ['container_name', text(part.name)],
              ['container_port', '8080']
            )
          ]
        : [])
    )
  ]
}

function instance(part: Part, setting: Setting): Block[] {
  return [
    role(part, 'ec2.amazonaws.com'),
    // Permite abrir um terminal na máquina sem chave SSH nem porta aberta
    attach(part, 'ssm', 'AmazonSSMManagedInstanceCore'),
    resource('aws_iam_instance_profile', part.name, ['role', `aws_iam_role.${part.name}.name`]),
    resource(
      'aws_instance',
      part.name,
      ['ami', 'data.aws_ssm_parameter.amazon_linux.value'],
      ['instance_type', '"t3.micro"'],
      ['subnet_id', `aws_subnet.${setting.isPublic(part) ? 'publica' : 'privada'}[0].id`],
      ['vpc_security_group_ids', `[${securityGroup(part)}]`],
      ['iam_instance_profile', `aws_iam_instance_profile.${part.name}.name`],
      ['tags', `{ Name = ${fullName(part)} }`],
      block('metadata_options', ['http_tokens', '"required"']),
      block('root_block_device', ['encrypted', 'true'])
    )
  ]
}

const subnetGroup = (type: string, part: Part): Block =>
  resource(type, part.name, ['name', fullName(part)], ['subnet_ids', PRIVATE])

const isMysql = (part: Part): boolean => /mysql|maria/i.test(part.node.label)

function rds(part: Part): Block[] {
  return [
    subnetGroup('aws_db_subnet_group', part),
    resource(
      'aws_db_instance',
      part.name,
      ['identifier', fullName(part)],
      ['engine', isMysql(part) ? '"mysql"' : '"postgres"'],
      ['engine_version', isMysql(part) ? '"8.4"' : '"17"'],
      ['instance_class', '"db.t4g.micro"'],
      ['allocated_storage', '20'],
      ['db_name', '"app"'],
      ['username', '"app"'],
      ['manage_master_user_password', 'true'],
      ['storage_encrypted', 'true'],
      ['backup_retention_period', '7'],
      ['db_subnet_group_name', `aws_db_subnet_group.${part.name}.name`],
      ['vpc_security_group_ids', `[${securityGroup(part)}]`],
      ['deletion_protection', 'true'],
      ['final_snapshot_identifier', `"\${var.projeto}-${part.name.replaceAll('_', '-')}-final"`]
    )
  ]
}

function aurora(part: Part): Block[] {
  const engine = isMysql(part) ? '"aurora-mysql"' : '"aurora-postgresql"'
  return [
    subnetGroup('aws_db_subnet_group', part),
    resource(
      'aws_rds_cluster',
      part.name,
      ['cluster_identifier', fullName(part)],
      ['engine', engine],
      ['database_name', '"app"'],
      ['master_username', '"app"'],
      ['manage_master_user_password', 'true'],
      ['storage_encrypted', 'true'],
      ['backup_retention_period', '7'],
      ['db_subnet_group_name', `aws_db_subnet_group.${part.name}.name`],
      ['vpc_security_group_ids', `[${securityGroup(part)}]`],
      ['deletion_protection', 'true'],
      ['final_snapshot_identifier', `"\${var.projeto}-${part.name.replaceAll('_', '-')}-final"`],
      block('serverlessv2_scaling_configuration', ['min_capacity', '0.5'], ['max_capacity', '4'])
    ),
    resource(
      'aws_rds_cluster_instance',
      part.name,
      ['cluster_identifier', `aws_rds_cluster.${part.name}.id`],
      ['engine', `aws_rds_cluster.${part.name}.engine`],
      ['instance_class', '"db.serverless"']
    )
  ]
}

function documentdb(part: Part): Block[] {
  return [
    subnetGroup('aws_docdb_subnet_group', part),
    resource(
      'aws_docdb_cluster',
      part.name,
      ['cluster_identifier', fullName(part)],
      ['master_username', '"app"'],
      ['manage_master_user_password', 'true'],
      ['storage_encrypted', 'true'],
      ['backup_retention_period', '7'],
      ['db_subnet_group_name', `aws_docdb_subnet_group.${part.name}.name`],
      ['vpc_security_group_ids', `[${securityGroup(part)}]`],
      ['deletion_protection', 'true'],
      ['final_snapshot_identifier', `"\${var.projeto}-${part.name.replaceAll('_', '-')}-final"`]
    ),
    resource(
      'aws_docdb_cluster_instance',
      part.name,
      ['cluster_identifier', `aws_docdb_cluster.${part.name}.id`],
      ['instance_class', '"db.t4g.medium"']
    )
  ]
}

function elasticache(part: Part): Block[] {
  return [
    subnetGroup('aws_elasticache_subnet_group', part),
    resource(
      'aws_elasticache_replication_group',
      part.name,
      ['replication_group_id', shortName(part, 40)],
      ['description', text(part.node.label)],
      ['engine', '"valkey"'],
      ['node_type', '"cache.t4g.micro"'],
      ['num_cache_clusters', '1'],
      ['at_rest_encryption_enabled', 'true'],
      ['transit_encryption_enabled', 'true'],
      ['subnet_group_name', `aws_elasticache_subnet_group.${part.name}.name`],
      ['security_group_ids', `[${securityGroup(part)}]`]
    )
  ]
}

const balancer =
  (type: 'application' | 'network') =>
  (part: Part): Block[] => [
    resource(
      'aws_lb',
      part.name,
      ['load_balancer_type', `"${type}"`],
      ['subnets', PUBLIC],
      ['security_groups', `[${securityGroup(part)}]`]
    )
  ]

/** Os blocos de cada serviço. O que não está aqui entra na lista do que ficou de fora. */
export const BUILDERS: Record<string, (part: Part, setting: Setting) => Block[]> = {
  lambda,
  fargate: container,
  ecs: container,
  ec2: instance,
  rds,
  aurora,
  documentdb,
  elasticache,
  alb: balancer('application'),
  nlb: balancer('network'),
  dynamodb: (part, setting) => [
    resource(
      'aws_dynamodb_table',
      part.name,
      ['name', fullName(part)],
      ['billing_mode', '"PAY_PER_REQUEST"'],
      ['hash_key', '"id"'],
      ...(setting.streamed(part)
        ? ([
            ['stream_enabled', 'true'],
            ['stream_view_type', '"NEW_AND_OLD_IMAGES"']
          ] as [string, string][])
        : []),
      block('attribute', ['name', '"id"'], ['type', '"S"']),
      block('point_in_time_recovery', ['enabled', 'true'])
    )
  ],
  s3: (part) => [
    // O nome de um bucket é único no mundo, então a AWS completa o final
    resource('aws_s3_bucket', part.name, [
      'bucket_prefix',
      `"\${var.projeto}-${part.name.replaceAll('_', '-').slice(0, 15).replace(/-$/, '')}-"`
    ]),
    resource(
      'aws_s3_bucket_public_access_block',
      part.name,
      ['bucket', `aws_s3_bucket.${part.name}.id`],
      ['block_public_acls', 'true'],
      ['block_public_policy', 'true'],
      ['ignore_public_acls', 'true'],
      ['restrict_public_buckets', 'true']
    )
  ],
  sqs: (part) => [
    resource(
      'aws_sqs_queue',
      `${part.name}_falhas`,
      ['name', `"\${var.projeto}-${part.name.replaceAll('_', '-')}-falhas"`],
      ['message_retention_seconds', '1209600']
    ),
    resource(
      'aws_sqs_queue',
      part.name,
      ['name', fullName(part)],
      // A AWS recomenda seis vezes o tempo limite da função que consome
      ['visibility_timeout_seconds', '180'],
      [
        'redrive_policy',
        `jsonencode(${object([
          ['deadLetterTargetArn', `aws_sqs_queue.${part.name}_falhas.arn`],
          ['maxReceiveCount', '5']
        ])})`
      ]
    )
  ],
  sns: (part) => [resource('aws_sns_topic', part.name, ['name', fullName(part)])],
  eventbridge: (part) => [
    resource('aws_cloudwatch_event_bus', part.name, ['name', fullName(part)])
  ],
  kinesis: (part) => [
    resource(
      'aws_kinesis_stream',
      part.name,
      ['name', fullName(part)],
      block('stream_mode_details', ['stream_mode', '"ON_DEMAND"'])
    )
  ],
  'api-gateway': (part) => [
    resource(
      'aws_apigatewayv2_api',
      part.name,
      ['name', fullName(part)],
      ['protocol_type', '"HTTP"']
    ),
    resource(
      'aws_apigatewayv2_stage',
      part.name,
      ['api_id', `aws_apigatewayv2_api.${part.name}.id`],
      ['name', '"$default"'],
      ['auto_deploy', 'true']
    )
  ],
  cognito: (part) => [
    resource('aws_cognito_user_pool', part.name, ['name', fullName(part)]),
    resource(
      'aws_cognito_user_pool_client',
      part.name,
      ['name', '"app"'],
      ['user_pool_id', `aws_cognito_user_pool.${part.name}.id`]
    )
  ],
  'secrets-manager': (part) => [
    resource('aws_secretsmanager_secret', part.name, ['name', fullName(part)])
  ],
  kms: (part) => [
    resource(
      'aws_kms_key',
      part.name,
      ['description', text(part.node.label)],
      ['enable_key_rotation', 'true']
    )
  ],
  ecr: (part) => [
    resource(
      'aws_ecr_repository',
      part.name,
      ['name', fullName(part)],
      block('image_scanning_configuration', ['scan_on_push', 'true'])
    )
  ]
}

/** Onde e como quem usa o serviço o encontra, e o que pode fazer com ele. */
interface Access {
  suffix: string
  value: (name: string) => string
  actions?: string[]
  resources?: (name: string) => string[]
}

export const ACCESS: Record<string, Access> = {
  dynamodb: {
    suffix: 'TABLE',
    value: (name) => `aws_dynamodb_table.${name}.name`,
    actions: ['GetItem', 'BatchGetItem', 'Query', 'PutItem', 'UpdateItem', 'DeleteItem'].map(
      (action) => `dynamodb:${action}`
    ),
    resources: (name) => [`aws_dynamodb_table.${name}.arn`]
  },
  s3: {
    suffix: 'BUCKET',
    value: (name) => `aws_s3_bucket.${name}.bucket`,
    actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject', 's3:ListBucket'],
    resources: (name) => [`aws_s3_bucket.${name}.arn`, `"\${aws_s3_bucket.${name}.arn}/*"`]
  },
  sqs: {
    suffix: 'QUEUE_URL',
    value: (name) => `aws_sqs_queue.${name}.url`,
    actions: ['sqs:SendMessage'],
    resources: (name) => [`aws_sqs_queue.${name}.arn`]
  },
  sns: {
    suffix: 'TOPIC_ARN',
    value: (name) => `aws_sns_topic.${name}.arn`,
    actions: ['sns:Publish'],
    resources: (name) => [`aws_sns_topic.${name}.arn`]
  },
  eventbridge: {
    suffix: 'BUS',
    value: (name) => `aws_cloudwatch_event_bus.${name}.name`,
    actions: ['events:PutEvents'],
    resources: (name) => [`aws_cloudwatch_event_bus.${name}.arn`]
  },
  kinesis: {
    suffix: 'STREAM',
    value: (name) => `aws_kinesis_stream.${name}.name`,
    actions: ['kinesis:PutRecord', 'kinesis:PutRecords'],
    resources: (name) => [`aws_kinesis_stream.${name}.arn`]
  },
  'secrets-manager': {
    suffix: 'SECRET_ARN',
    value: (name) => `aws_secretsmanager_secret.${name}.arn`,
    actions: ['secretsmanager:GetSecretValue'],
    resources: (name) => [`aws_secretsmanager_secret.${name}.arn`]
  },
  rds: { suffix: 'HOST', value: (name) => `aws_db_instance.${name}.address` },
  aurora: { suffix: 'HOST', value: (name) => `aws_rds_cluster.${name}.endpoint` },
  documentdb: { suffix: 'HOST', value: (name) => `aws_docdb_cluster.${name}.endpoint` },
  elasticache: {
    suffix: 'HOST',
    value: (name) => `aws_elasticache_replication_group.${name}.primary_endpoint_address`
  }
}

/** Segredo com o usuário e a senha que a AWS criou para o banco. */
export const MANAGED_SECRET: Record<string, (name: string) => string> = {
  rds: (name) => `aws_db_instance.${name}.master_user_secret[0].secret_arn`,
  aurora: (name) => `aws_rds_cluster.${name}.master_user_secret[0].secret_arn`,
  documentdb: (name) => `aws_docdb_cluster.${name}.master_user_secret[0].secret_arn`
}

/** Porta que o grupo de segurança de cada serviço abre para quem está ligado a ele. */
export const portOf = (part: Part): number => {
  switch (part.service) {
    case 'rds':
    case 'aurora':
      return isMysql(part) ? 3306 : 5432
    case 'documentdb':
      return 27017
    case 'elasticache':
      return 6379
    case 'alb':
    case 'nlb':
      return 80
    default:
      return 8080
  }
}
