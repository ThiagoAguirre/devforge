import { CloudWatchClient, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch'
import { CostExplorerClient, GetCostAndUsageCommand } from '@aws-sdk/client-cost-explorer'
import { DescribeInstancesCommand, EC2Client } from '@aws-sdk/client-ec2'
import { LambdaClient, ListFunctionsCommand } from '@aws-sdk/client-lambda'
import { DescribeDBInstancesCommand, RDSClient } from '@aws-sdk/client-rds'
import { ListBucketsCommand, S3Client } from '@aws-sdk/client-s3'
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { loadSharedConfigFiles } from '@smithy/shared-ini-file-loader'
import type {
  AwsMetric,
  AwsMetricTarget,
  AwsOverview,
  AwsResource,
  AwsService,
  AwsServiceId,
  AwsSettings,
  CostReport
} from '../../../../shared/aws'
import { UserError } from '../../../core/errors'

const HOUR_MS = 3_600_000

export async function listProfiles(): Promise<string[]> {
  const { configFile, credentialsFile } = await loadSharedConfigFiles({ ignoreCache: true })
  return [...new Set([...Object.keys(configFile), ...Object.keys(credentialsFile)])].sort()
}

interface ClientConfig {
  region: string
  credentials: ReturnType<typeof fromNodeProviderChain>
  maxAttempts: number
}

/** As chaves são lidas do próprio computador a cada uso; o app não guarda nenhuma. */
const config = ({ profile, region }: AwsSettings): ClientConfig => ({
  region,
  credentials: fromNodeProviderChain(profile ? { profile } : {}),
  maxAttempts: 2
})

function explain(error: unknown): string {
  const { name, message } = error as Error
  if (/CredentialsProviderError|TokenProviderError/.test(name)) {
    return /sso/i.test(message)
      ? 'O login SSO expirou. Rode "aws sso login" no terminal.'
      : 'Não encontrei credenciais. Rode "aws configure" no terminal.'
  }
  if (/AccessDenied|Unauthorized|NotAuthorized/i.test(name)) return 'Sem permissão para ler.'
  if (/InvalidClientTokenId|SignatureDoesNotMatch|ExpiredToken|AuthFailure/.test(name)) {
    return 'As credenciais são inválidas ou expiraram.'
  }
  if (/ENOTFOUND|ECONNREFUSED|TimeoutError/.test(`${name} ${message}`)) {
    return 'Não consegui falar com a AWS. Confira a internet e a região.'
  }
  return message || name
}

async function orExplain<T>(action: Promise<T>): Promise<T> {
  try {
    return await action
  } catch (error) {
    throw new UserError(explain(error))
  }
}

async function instances(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new EC2Client(config(settings))
  const resources: AwsResource[] = []
  let NextToken: string | undefined
  do {
    const page = await client.send(new DescribeInstancesCommand({ NextToken }))
    for (const item of page.Reservations?.flatMap((group) => group.Instances ?? []) ?? []) {
      resources.push({
        id: item.InstanceId!,
        name: item.Tags?.find((tag) => tag.Key === 'Name')?.Value || item.InstanceId!,
        detail: [item.InstanceType, item.PublicIpAddress].filter(Boolean).join(' · '),
        state: item.State?.Name ?? ''
      })
    }
    NextToken = page.NextToken
  } while (NextToken)
  return resources
}

async function databases(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new RDSClient(config(settings))
  const resources: AwsResource[] = []
  let Marker: string | undefined
  do {
    const page = await client.send(new DescribeDBInstancesCommand({ Marker }))
    for (const item of page.DBInstances ?? []) {
      resources.push({
        id: item.DBInstanceIdentifier!,
        name: item.DBInstanceIdentifier!,
        detail: `${item.Engine} ${item.EngineVersion ?? ''} · ${item.DBInstanceClass}`,
        state: item.DBInstanceStatus ?? ''
      })
    }
    Marker = page.Marker
  } while (Marker)
  return resources
}

async function functions(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new LambdaClient(config(settings))
  const resources: AwsResource[] = []
  let Marker: string | undefined
  do {
    const page = await client.send(new ListFunctionsCommand({ Marker }))
    for (const item of page.Functions ?? []) {
      resources.push({
        id: item.FunctionName!,
        name: item.FunctionName!,
        detail: `${item.Runtime ?? 'imagem'} · ${item.MemorySize} MB`,
        state: ''
      })
    }
    Marker = page.NextMarker
  } while (Marker)
  return resources
}

async function buckets(settings: AwsSettings): Promise<AwsResource[]> {
  const { Buckets = [] } = await new S3Client(config(settings)).send(new ListBucketsCommand({}))
  return Buckets.map((bucket) => ({
    id: bucket.Name!,
    name: bucket.Name!,
    detail: `criado em ${bucket.CreationDate?.toLocaleDateString('pt-BR') ?? '?'}`,
    state: ''
  }))
}

const SERVICES: [AwsServiceId, (settings: AwsSettings) => Promise<AwsResource[]>][] = [
  ['ec2', instances],
  ['rds', databases],
  ['lambda', functions],
  ['s3', buckets]
]

export async function readAws(settings: AwsSettings): Promise<AwsOverview> {
  const identity = await orExplain(
    new STSClient(config(settings)).send(new GetCallerIdentityCommand({}))
  )
  const services = await Promise.all(
    SERVICES.map(async ([id, read]): Promise<AwsService> => {
      try {
        return { id, resources: await read(settings), problem: null }
      } catch (error) {
        return { id, resources: [], problem: explain(error) }
      }
    })
  )
  return { account: identity.Account ?? '', identity: identity.Arn ?? '', services }
}

const METRICS = {
  ec2: { namespace: 'AWS/EC2', name: 'CPUUtilization', dimension: 'InstanceId', stat: 'Average' },
  rds: {
    namespace: 'AWS/RDS',
    name: 'CPUUtilization',
    dimension: 'DBInstanceIdentifier',
    stat: 'Average'
  },
  lambda: { namespace: 'AWS/Lambda', name: 'Invocations', dimension: 'FunctionName', stat: 'Sum' }
}

/** Últimas 24 horas, em intervalos de 15 minutos. */
export async function readMetric(
  settings: AwsSettings,
  target: AwsMetricTarget
): Promise<AwsMetric> {
  const metric = METRICS[target.service]
  const now = Date.now()
  const { MetricDataResults } = await orExplain(
    new CloudWatchClient(config(settings)).send(
      new GetMetricDataCommand({
        StartTime: new Date(now - 24 * HOUR_MS),
        EndTime: new Date(now),
        ScanBy: 'TimestampAscending',
        MetricDataQueries: [
          {
            Id: 'm1',
            MetricStat: {
              Metric: {
                Namespace: metric.namespace,
                MetricName: metric.name,
                Dimensions: [{ Name: metric.dimension, Value: target.id }]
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
    label: target.service === 'lambda' ? 'Execuções a cada 15 min' : 'Uso de CPU',
    unit: target.service === 'lambda' ? '' : '%',
    points: Timestamps.map((time, i) => ({ time: time.toISOString(), value: Values[i] }))
  }
}

export async function readCosts(settings: AwsSettings): Promise<CostReport> {
  const day = (date: Date): string => date.toISOString().slice(0, 10)
  const now = new Date()
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  // O fim é exclusivo: amanhã inclui o dia de hoje
  const end = new Date(now.getTime() + 24 * HOUR_MS)
  // O Cost Explorer só existe em us-east-1
  const client = new CostExplorerClient(config({ ...settings, region: 'us-east-1' }))
  const { ResultsByTime = [] } = await orExplain(
    client.send(
      new GetCostAndUsageCommand({
        TimePeriod: { Start: day(start), End: day(end) },
        Granularity: 'MONTHLY',
        Metrics: ['UnblendedCost'],
        GroupBy: [{ Type: 'DIMENSION', Key: 'SERVICE' }]
      })
    )
  )
  // No último dia do mês, "amanhã" já cai no mês seguinte: usa só o mês corrente
  const groups = ResultsByTime[0]?.Groups ?? []
  const services = groups
    .map((group) => ({
      name: group.Keys?.[0] ?? '?',
      amount: Number(group.Metrics?.UnblendedCost?.Amount ?? 0)
    }))
    .sort((a, b) => b.amount - a.amount)
  return {
    total: services.reduce((total, service) => total + service.amount, 0),
    currency: groups[0]?.Metrics?.UnblendedCost?.Unit ?? 'USD',
    services: services.filter((service) => service.amount >= 0.01)
  }
}
