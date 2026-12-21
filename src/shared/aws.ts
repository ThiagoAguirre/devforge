export interface AwsSettings {
  /** Nome do perfil em ~/.aws; vazio usa a credencial padrão do computador */
  profile: string
  region: string
}

export type AwsServiceId = 'ec2' | 'rds' | 'lambda' | 's3'

export interface AwsResource {
  id: string
  name: string
  detail: string
  state: string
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

export interface AwsMetricTarget {
  service: 'ec2' | 'rds' | 'lambda'
  id: string
}

export interface AwsMetric {
  label: string
  unit: string
  points: { time: string; value: number }[]
}

export interface CostReport {
  /** Mês corrente até hoje */
  total: number
  currency: string
  services: { name: string; amount: number }[]
}
