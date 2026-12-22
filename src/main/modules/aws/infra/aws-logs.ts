import { CloudWatchLogsClient, FilterLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs'
import type { AwsLogLine, AwsSettings } from '../../../../shared/aws'
import { config, orExplain } from './aws-config'

const MINUTE_MS = 60_000
const MAX_LINES = 500
const ENOUGH_LINES = 100
/** A AWS pode devolver páginas vazias enquanto procura */
const MAX_PAGES = 10
const MAX_TEXT = 5000

/** Entre aspas, a AWS procura o texto como foi escrito em vez de ler como uma expressão. */
export const literalPattern = (text: string): string | undefined =>
  text ? `"${text.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"` : undefined

export async function readLogs(
  settings: AwsSettings,
  group: string,
  filter: string
): Promise<AwsLogLine[]> {
  // A AWS entrega da mais antiga para a mais nova. Em grupos cheios, a hora inteira não
  // caberia nas páginas e faltariam justo as linhas de agora.
  const recent = await readSince(5 * MINUTE_MS, settings, group, filter)
  if (recent.length >= ENOUGH_LINES) return recent
  return readSince(60 * MINUTE_MS, settings, group, filter)
}

async function readSince(
  period: number,
  settings: AwsSettings,
  group: string,
  filter: string
): Promise<AwsLogLine[]> {
  const client = new CloudWatchLogsClient(config(settings))
  const startTime = Date.now() - period
  const lines: AwsLogLine[] = []
  let nextToken: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const result = await orExplain(
      client.send(
        new FilterLogEventsCommand({
          logGroupName: group,
          startTime,
          filterPattern: literalPattern(filter),
          nextToken
        })
      )
    )
    for (const event of result.events ?? []) {
      lines.push({
        time: new Date(event.timestamp ?? 0).toISOString(),
        stream: event.logStreamName ?? '',
        text: (event.message ?? '').trimEnd().slice(0, MAX_TEXT)
      })
    }
    nextToken = result.nextToken
    if (!nextToken) break
  }
  return lines.slice(-MAX_LINES).reverse()
}
