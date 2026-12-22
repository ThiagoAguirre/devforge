import type { GraphNode, NodeKind } from '../../../../shared/architecture'

export interface AwsService {
  id: string
  kind: NodeKind
  label: string
  /** Como as pessoas costumam escrever o nome, sem "Amazon" ou "AWS" na frente */
  names: string[]
  /** Apoia o sistema, mas não recebe as requisições; a IA não o coloca no caminho da carga */
  support?: true
}

/** Catálogo por assunto. O desenho oficial de cada um fica em assets/aws/<id>.svg. */
export const SERVICE_GROUPS: { title: string; services: AwsService[] }[] = [
  {
    title: 'Computação',
    services: [
      { id: 'ec2', kind: 'service', label: 'Amazon EC2', names: ['ec2'] },
      { id: 'lambda', kind: 'service', label: 'AWS Lambda', names: ['lambda'] },
      { id: 'app-runner', kind: 'service', label: 'AWS App Runner', names: ['app runner'] },
      {
        id: 'beanstalk',
        kind: 'service',
        label: 'Elastic Beanstalk',
        names: ['elastic beanstalk', 'beanstalk']
      },
      { id: 'batch', kind: 'service', label: 'AWS Batch', names: ['batch'] }
    ]
  },
  {
    title: 'Containers',
    services: [
      { id: 'fargate', kind: 'service', label: 'ECS Fargate', names: ['ecs fargate', 'fargate'] },
      { id: 'ecs', kind: 'service', label: 'Amazon ECS', names: ['ecs'] },
      { id: 'eks', kind: 'service', label: 'Amazon EKS', names: ['eks'] },
      { id: 'ecr', kind: 'external', label: 'Amazon ECR', names: ['ecr'], support: true }
    ]
  },
  {
    title: 'Rede e entrega',
    services: [
      { id: 'cloudfront', kind: 'external', label: 'Amazon CloudFront', names: ['cloudfront'] },
      { id: 'route53', kind: 'external', label: 'Amazon Route 53', names: ['route 53', 'route53'] },
      { id: 'api-gateway', kind: 'external', label: 'API Gateway', names: ['api gateway'] },
      {
        id: 'alb',
        kind: 'external',
        label: 'AWS ALB',
        names: ['alb', 'application load balancer']
      },
      { id: 'nlb', kind: 'external', label: 'AWS NLB', names: ['nlb', 'network load balancer'] },
      { id: 'vpc', kind: 'external', label: 'Amazon VPC', names: ['vpc'], support: true },
      { id: 'appsync', kind: 'external', label: 'AWS AppSync', names: ['appsync'] }
    ]
  },
  {
    title: 'Banco de dados',
    services: [
      { id: 'rds', kind: 'database', label: 'Amazon RDS', names: ['rds'] },
      { id: 'aurora', kind: 'database', label: 'Amazon Aurora', names: ['aurora'] },
      { id: 'dynamodb', kind: 'database', label: 'DynamoDB', names: ['dynamodb'] },
      { id: 'documentdb', kind: 'database', label: 'Amazon DocumentDB', names: ['documentdb'] },
      { id: 'elasticache', kind: 'cache', label: 'ElastiCache', names: ['elasticache'] },
      { id: 'memorydb', kind: 'cache', label: 'Amazon MemoryDB', names: ['memorydb'] },
      { id: 'opensearch', kind: 'database', label: 'Amazon OpenSearch', names: ['opensearch'] },
      { id: 'redshift', kind: 'database', label: 'Amazon Redshift', names: ['redshift'] }
    ]
  },
  {
    title: 'Armazenamento',
    services: [
      { id: 's3', kind: 'external', label: 'Amazon S3', names: ['s3'] },
      { id: 'efs', kind: 'external', label: 'Amazon EFS', names: ['efs'] }
    ]
  },
  {
    title: 'Mensagens e integração',
    services: [
      { id: 'sqs', kind: 'queue', label: 'Amazon SQS', names: ['sqs'] },
      { id: 'sns', kind: 'queue', label: 'Amazon SNS', names: ['sns'] },
      { id: 'eventbridge', kind: 'queue', label: 'Amazon EventBridge', names: ['eventbridge'] },
      {
        id: 'step-functions',
        kind: 'service',
        label: 'AWS Step Functions',
        names: ['step functions']
      },
      { id: 'kinesis', kind: 'queue', label: 'Kinesis Data Streams', names: ['kinesis'] },
      { id: 'msk', kind: 'queue', label: 'Amazon MSK', names: ['msk'] },
      { id: 'mq', kind: 'queue', label: 'Amazon MQ', names: ['mq'] },
      { id: 'ses', kind: 'external', label: 'Amazon SES', names: ['ses'] }
    ]
  },
  {
    title: 'Dados e IA',
    services: [
      { id: 'bedrock', kind: 'external', label: 'Amazon Bedrock', names: ['bedrock'] },
      { id: 'sagemaker', kind: 'external', label: 'Amazon SageMaker AI', names: ['sagemaker'] },
      { id: 'athena', kind: 'external', label: 'Amazon Athena', names: ['athena'] },
      { id: 'glue', kind: 'service', label: 'AWS Glue', names: ['glue'] }
    ]
  },
  {
    title: 'Segurança e acesso',
    services: [
      { id: 'cognito', kind: 'external', label: 'Amazon Cognito', names: ['cognito'] },
      { id: 'iam', kind: 'external', label: 'AWS IAM', names: ['iam'], support: true },
      { id: 'waf', kind: 'external', label: 'AWS WAF', names: ['waf'] },
      {
        id: 'secrets-manager',
        kind: 'external',
        label: 'AWS Secrets Manager',
        names: ['secrets manager']
      },
      { id: 'kms', kind: 'external', label: 'AWS KMS', names: ['kms'] }
    ]
  },
  {
    title: 'Operação',
    services: [
      {
        id: 'cloudwatch',
        kind: 'external',
        label: 'Amazon CloudWatch',
        names: ['cloudwatch'],
        support: true
      },
      {
        id: 'x-ray',
        kind: 'external',
        label: 'AWS X-Ray',
        names: ['x-ray', 'xray'],
        support: true
      },
      {
        id: 'cloudtrail',
        kind: 'external',
        label: 'AWS CloudTrail',
        names: ['cloudtrail'],
        support: true
      },
      {
        id: 'cloudformation',
        kind: 'external',
        label: 'AWS CloudFormation',
        names: ['cloudformation'],
        support: true
      }
    ]
  }
]

export const SERVICES = SERVICE_GROUPS.flatMap((group) => group.services)

/**
 * Serviço de uma caixa. Desenhos antigos não têm o código, então vale o começo do nome:
 * "Lambda da API" é Lambda, mas "Gateway de pagamento" não é o API Gateway.
 */
export function serviceOf(node: Pick<GraphNode, 'label' | 'service'>): AwsService | undefined {
  if (node.service) return SERVICES.find((item) => item.id === node.service)
  const label = node.label.toLowerCase().replace(/^(amazon|aws)\s+/, '')
  return SERVICES.find((item) =>
    item.names.some((name) => label === name || new RegExp(`^${name}(?![\\w-])`).test(label))
  )
}

export function matches(service: AwsService, search: string): boolean {
  const text = search.trim().toLowerCase()
  return [service.label.toLowerCase(), ...service.names].some((name) => name.includes(text))
}
