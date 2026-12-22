import { CostExplorerClient, GetCostAndUsageCommand } from '@aws-sdk/client-cost-explorer'
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts'
import { loadSharedConfigFiles } from '@smithy/shared-ini-file-loader'
import type { AwsOverview, AwsService, AwsSettings, CostReport } from '../../../../shared/aws'
import { config, explain, orExplain } from './aws-config'
import { RESOURCES } from './aws-resources'

const DAY_MS = 86_400_000

export async function listProfiles(): Promise<string[]> {
  const { configFile, credentialsFile } = await loadSharedConfigFiles({ ignoreCache: true })
  return [...new Set([...Object.keys(configFile), ...Object.keys(credentialsFile)])].sort()
}

export async function readAws(settings: AwsSettings): Promise<AwsOverview> {
  const identity = await orExplain(
    new STSClient(config(settings)).send(new GetCallerIdentityCommand({}))
  )
  const services = await Promise.all(
    RESOURCES.map(async ([id, read]): Promise<AwsService> => {
      try {
        return { id, resources: await read(settings), problem: null }
      } catch (error) {
        return { id, resources: [], problem: explain(error) }
      }
    })
  )
  return { account: identity.Account ?? '', identity: identity.Arn ?? '', services }
}

export async function readCosts(settings: AwsSettings): Promise<CostReport> {
  const day = (date: Date): string => date.toISOString().slice(0, 10)
  const now = new Date()
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  // O fim é exclusivo: amanhã inclui o dia de hoje
  const end = new Date(now.getTime() + DAY_MS)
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
