import type { GraphNode, NodeKind } from '../../../../shared/architecture'

export interface AwsService {
  id: string
  kind: NodeKind
  label: string
  /** Como as pessoas costumam escrever o nome, sem "Amazon" ou "AWS" na frente */
  names: string[]
}

export const SERVICES: AwsService[] = [
  { id: 'cloudfront', kind: 'external', label: 'Amazon CloudFront', names: ['cloudfront'] },
  { id: 'api-gateway', kind: 'external', label: 'API Gateway', names: ['api gateway'] },
  { id: 'alb', kind: 'external', label: 'AWS ALB', names: ['alb'] },
  { id: 'ec2', kind: 'service', label: 'Amazon EC2', names: ['ec2'] },
  { id: 'fargate', kind: 'service', label: 'ECS Fargate', names: ['ecs fargate', 'fargate'] },
  { id: 'lambda', kind: 'service', label: 'AWS Lambda', names: ['lambda'] },
  { id: 'rds', kind: 'database', label: 'Amazon RDS', names: ['rds'] },
  { id: 'aurora', kind: 'database', label: 'Amazon Aurora', names: ['aurora'] },
  { id: 'dynamodb', kind: 'database', label: 'DynamoDB', names: ['dynamodb'] },
  { id: 'elasticache', kind: 'cache', label: 'ElastiCache', names: ['elasticache'] },
  { id: 'sqs', kind: 'queue', label: 'Amazon SQS', names: ['sqs'] },
  { id: 'sns', kind: 'queue', label: 'Amazon SNS', names: ['sns'] },
  { id: 's3', kind: 'external', label: 'Amazon S3', names: ['s3'] }
]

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
