export interface AwsSettings {
  /** Nome do perfil em ~/.aws; vazio usa a credencial padrão do computador */
  profile: string
  region: string
}

export type AwsServiceId =
  | 'ec2'
  | 'ecs'
  | 'lambda'
  | 'rds'
  | 'dynamodb'
  | 's3'
  | 'sqs'
  | 'sns'
  | 'apigateway'
  | 'cloudfront'
  | 'logs'

export interface AwsResource {
  id: string
  name: string
  detail: string
  state: string
  /** Grupo do CloudWatch com os logs deste recurso */
  logGroup?: string
}

export interface AwsService {
  id: AwsServiceId
  resources: AwsResource[]
  /** Sem permissão ou erro só neste serviço */
  problem: string | null
}

export interface AwsOverview {
  account: string
  identity: string
  services: AwsService[]
}

/** S3 só mede uma vez por dia, e grupos de logs não têm uma métrica útil */
export type AwsMeasured = Exclude<AwsServiceId, 's3' | 'logs'>

export interface AwsMetricTarget {
  service: AwsMeasured
  id: string
}

export interface AwsMetric {
  label: string
  unit: string
  points: { time: string; value: number }[]
}

export interface AwsLogLine {
  time: string
  stream: string
  text: string
}

export interface CostReport {
  /** Mês corrente até hoje */
  total: number
  currency: string
  services: { name: string; amount: number }[]
}
