import { APIGatewayClient, GetRestApisCommand } from '@aws-sdk/client-api-gateway'
import { ApiGatewayV2Client, GetApisCommand } from '@aws-sdk/client-apigatewayv2'
import { CloudFrontClient, ListDistributionsCommand } from '@aws-sdk/client-cloudfront'
import { CloudWatchLogsClient, DescribeLogGroupsCommand } from '@aws-sdk/client-cloudwatch-logs'
import { DescribeTableCommand, DynamoDBClient, ListTablesCommand } from '@aws-sdk/client-dynamodb'
import { DescribeInstancesCommand, EC2Client } from '@aws-sdk/client-ec2'
import {
  DescribeServicesCommand,
  ECSClient,
  ListClustersCommand,
  ListServicesCommand
} from '@aws-sdk/client-ecs'
import { LambdaClient, ListFunctionsCommand } from '@aws-sdk/client-lambda'
import { DescribeDBInstancesCommand, RDSClient } from '@aws-sdk/client-rds'
import { ListBucketsCommand, S3Client } from '@aws-sdk/client-s3'
import { ListTopicsCommand, SNSClient } from '@aws-sdk/client-sns'
import { GetQueueAttributesCommand, ListQueuesCommand, SQSClient } from '@aws-sdk/client-sqs'
import type { AwsResource, AwsServiceId, AwsSettings } from '../../../../shared/aws'
import { config } from './aws-config'

/** Contas grandes: o que passa disso não aparece na tela */
const MAX_RESOURCES = 200
const PARALLEL = 10

/** Segue as páginas até acabar ou chegar ao limite. */
async function pages<T>(
  read: (token: string | undefined) => Promise<{ items: T[] | undefined; next?: string }>
): Promise<T[]> {
  const found: T[] = []
  let token: string | undefined
  do {
    const page = await read(token)
    found.push(...(page.items ?? []))
    token = page.next
  } while (token && found.length < MAX_RESOURCES)
  return found.slice(0, MAX_RESOURCES)
}

/** Um pedido por item, poucos de cada vez para a AWS não recusar por excesso. */
async function each<T, R>(items: T[], action: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  for (let i = 0; i < items.length; i += PARALLEL) {
    results.push(...(await Promise.all(items.slice(i, i + PARALLEL).map(action))))
  }
  return results
}

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) =>
    items.slice(i * size, (i + 1) * size)
  )

const lastPart = (arn: string, separator: string): string =>
  arn.slice(arn.lastIndexOf(separator) + 1)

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
        state: '',
        logGroup: item.LoggingConfig?.LogGroup ?? `/aws/lambda/${item.FunctionName}`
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

async function containers(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new ECSClient(config(settings))
  const clusters = await pages(async (nextToken) => {
    const page = await client.send(new ListClustersCommand({ nextToken }))
    return { items: page.clusterArns, next: page.nextToken }
  })
  const perCluster = await each(clusters, async (cluster) => {
    const arns = await pages(async (nextToken) => {
      const page = await client.send(new ListServicesCommand({ cluster, nextToken }))
      return { items: page.serviceArns, next: page.nextToken }
    })
    const name = lastPart(cluster, '/')
    // A AWS descreve no máximo 10 serviços por pedido
    const described = await each(chunks(arns, 10), (services) =>
      client.send(new DescribeServicesCommand({ cluster, services }))
    )
    return described
      .flatMap((page) => page.services ?? [])
      .map((item) => ({
        id: `${name}/${item.serviceName}`,
        name: item.serviceName!,
        detail: `${name} · ${item.runningCount} de ${item.desiredCount} tarefas`,
        state: (item.status ?? '').toLowerCase()
      }))
  })
  return perCluster.flat()
}

async function tables(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new DynamoDBClient(config(settings))
  const names = await pages(async (ExclusiveStartTableName) => {
    const page = await client.send(new ListTablesCommand({ ExclusiveStartTableName }))
    return { items: page.TableNames, next: page.LastEvaluatedTableName }
  })
  return each(names, async (name) => {
    const { Table } = await client.send(new DescribeTableCommand({ TableName: name }))
    const count = (Table?.ItemCount ?? 0).toLocaleString('pt-BR')
    const mode =
      Table?.BillingModeSummary?.BillingMode === 'PAY_PER_REQUEST' ? 'sob demanda' : 'provisionada'
    return {
      id: name,
      name,
      detail: `cerca de ${count} itens · ${mode}`,
      state: (Table?.TableStatus ?? '').toLowerCase()
    }
  })
}

async function queues(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new SQSClient(config(settings))
  const urls = await pages(async (NextToken) => {
    const page = await client.send(new ListQueuesCommand({ NextToken, MaxResults: 100 }))
    return { items: page.QueueUrls, next: page.NextToken }
  })
  return each(urls, async (url) => {
    const { Attributes } = await client.send(
      new GetQueueAttributesCommand({
        QueueUrl: url,
        AttributeNames: ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible']
      })
    )
    const name = lastPart(url, '/')
    const waiting = Attributes?.ApproximateNumberOfMessages ?? '?'
    const reading = Attributes?.ApproximateNumberOfMessagesNotVisible ?? '?'
    return { id: name, name, detail: `${waiting} na fila · ${reading} em leitura`, state: '' }
  })
}

async function topics(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new SNSClient(config(settings))
  const found = await pages(async (NextToken) => {
    const page = await client.send(new ListTopicsCommand({ NextToken }))
    return { items: page.Topics, next: page.NextToken }
  })
  return found.map((topic) => {
    const name = lastPart(topic.TopicArn!, ':')
    return { id: name, name, detail: name.endsWith('.fifo') ? 'FIFO' : 'padrão', state: '' }
  })
}

/** O API Gateway tem duas gerações, com serviços e métricas diferentes. */
async function apis(settings: AwsSettings): Promise<AwsResource[]> {
  const rest = new APIGatewayClient(config(settings))
  const http = new ApiGatewayV2Client(config(settings))
  const [first, second] = await Promise.all([
    pages(async (position) => {
      const page = await rest.send(new GetRestApisCommand({ position, limit: 100 }))
      return { items: page.items, next: page.position }
    }),
    pages(async (NextToken) => {
      const page = await http.send(new GetApisCommand({ NextToken }))
      return { items: page.Items, next: page.NextToken }
    })
  ])
  return [
    ...first.map((api) => ({
      id: `rest:${api.name}`,
      name: api.name ?? api.id!,
      detail: 'REST',
      state: ''
    })),
    ...second.map((api) => ({
      id: `${api.ProtocolType === 'WEBSOCKET' ? 'ws' : 'http'}:${api.ApiId}`,
      name: api.Name ?? api.ApiId!,
      detail: `${api.ProtocolType} · ${api.ApiEndpoint ?? ''}`,
      state: ''
    }))
  ]
}

async function distributions(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new CloudFrontClient(config(settings))
  const found = await pages(async (Marker) => {
    const { DistributionList: page } = await client.send(new ListDistributionsCommand({ Marker }))
    return { items: page?.Items, next: page?.IsTruncated ? page.NextMarker : undefined }
  })
  return found.map((item) => ({
    id: item.Id!,
    name: item.Aliases?.Items?.[0] ?? item.DomainName!,
    detail: [item.Id, item.Enabled ? '' : 'desativada'].filter(Boolean).join(' · '),
    state: item.Status === 'Deployed' ? 'publicada' : 'publicando'
  }))
}

async function logGroups(settings: AwsSettings): Promise<AwsResource[]> {
  const client = new CloudWatchLogsClient(config(settings))
  const found = await pages(async (nextToken) => {
    const page = await client.send(new DescribeLogGroupsCommand({ nextToken }))
    return { items: page.logGroups, next: page.nextToken }
  })
  return found.map((group) => ({
    id: group.logGroupName!,
    name: group.logGroupName!,
    detail: [
      `${((group.storedBytes ?? 0) / 1024 ** 2).toFixed(1)} MB`,
      group.retentionInDays ? `guarda ${group.retentionInDays} dias` : 'nunca apaga'
    ].join(' · '),
    state: '',
    logGroup: group.logGroupName
  }))
}

export const RESOURCES: [AwsServiceId, (settings: AwsSettings) => Promise<AwsResource[]>][] = [
  ['ec2', instances],
  ['ecs', containers],
  ['lambda', functions],
  ['rds', databases],
  ['dynamodb', tables],
  ['s3', buckets],
  ['sqs', queues],
  ['sns', topics],
  ['apigateway', apis],
  ['cloudfront', distributions],
  ['logs', logGroups]
]
