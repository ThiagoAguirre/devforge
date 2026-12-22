import { CloudWatchClient, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch'
import type { AwsMeasured, AwsMetric, AwsMetricTarget, AwsSettings } from '../../../../shared/aws'
import { config, orExplain } from './aws-config'

const DAY_MS = 86_400_000

interface Metric {
  namespace: string
  name: string
  stat: 'Average' | 'Sum' | 'Maximum'
  label: string
  unit?: string
  dimensions: Record<string, string>
}

const cpu = (namespace: string, dimensions: Record<string, string>): Metric => ({
  namespace,
  name: 'CPUUtilization',
  stat: 'Average',
  label: 'Uso de CPU',
  unit: '%',
  dimensions
})

function gatewayMetric(id: string): Metric {
  const [kind, value] = [id.slice(0, id.indexOf(':')), id.slice(id.indexOf(':') + 1)]
  return {
    namespace: 'AWS/ApiGateway',
    name: kind === 'ws' ? 'MessageCount' : 'Count',
    stat: 'Sum',
    label: 'Chamadas a cada 15 min',
    dimensions: kind === 'rest' ? { ApiName: value } : { ApiId: value }
  }
}

/** A medida mais útil de cada serviço. */
const METRICS: Record<AwsMeasured, (id: string) => Metric> = {
  ec2: (id) => cpu('AWS/EC2', { InstanceId: id }),
  rds: (id) => cpu('AWS/RDS', { DBInstanceIdentifier: id }),
  ecs: (id) => {
    const [ClusterName, ServiceName = ''] = id.split('/')
    return cpu('AWS/ECS', { ClusterName, ServiceName })
  },
  lambda: (id) => ({
    namespace: 'AWS/Lambda',
    name: 'Invocations',
    stat: 'Sum',
    label: 'Execuções a cada 15 min',
    dimensions: { FunctionName: id }
  }),
  dynamodb: (id) => ({
    namespace: 'AWS/DynamoDB',
    name: 'ConsumedReadCapacityUnits',
    stat: 'Sum',
    label: 'Leituras consumidas a cada 15 min',
    dimensions: { TableName: id }
  }),
  sqs: (id) => ({
    namespace: 'AWS/SQS',
    name: 'ApproximateNumberOfMessagesVisible',
    stat: 'Maximum',
    label: 'Mensagens esperando na fila',
    dimensions: { QueueName: id }
  }),
  sns: (id) => ({
    namespace: 'AWS/SNS',
    name: 'NumberOfMessagesPublished',
    stat: 'Sum',
    label: 'Publicações a cada 15 min',
    dimensions: { TopicName: id }
  }),
  apigateway: gatewayMetric,
  cloudfront: (id) => ({
    namespace: 'AWS/CloudFront',
    name: 'Requests',
    stat: 'Sum',
    label: 'Pedidos a cada 15 min',
    dimensions: { DistributionId: id, Region: 'Global' }
  })
}

/** Últimas 24 horas, em intervalos de 15 minutos. */
export async function readMetric(
  settings: AwsSettings,
  target: AwsMetricTarget
): Promise<AwsMetric> {
  const metric = METRICS[target.service](target.id)
  // O CloudFront é global e só publica métricas em us-east-1
  const region = target.service === 'cloudfront' ? 'us-east-1' : settings.region
  const now = Date.now()
  const { MetricDataResults } = await orExplain(
    new CloudWatchClient(config({ ...settings, region })).send(
      new GetMetricDataCommand({
        StartTime: new Date(now - DAY_MS),
        EndTime: new Date(now),
        ScanBy: 'TimestampAscending',
        MetricDataQueries: [
          {
            Id: 'm1',
            MetricStat: {
              Metric: {
                Namespace: metric.namespace,
                MetricName: metric.name,
                Dimensions: Object.entries(metric.dimensions).map(([Name, Value]) => ({
                  Name,
                  Value
                }))
              },
              Period: 900,
              Stat: metric.stat
            }
          }
        ]
      })
    )
  )
  const { Timestamps = [], Values = [] } = MetricDataResults?.[0] ?? {}
  return {
    label: metric.label,
    unit: metric.unit ?? '',
    points: Timestamps.map((time, i) => ({ time: time.toISOString(), value: Values[i] }))
  }
}
