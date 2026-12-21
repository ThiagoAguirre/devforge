import type { ConnectionFields, QueryResult, SchemaTable } from '../../../../shared/database'

export type Credentials = ConnectionFields & { password: string }

export interface DatabaseDriver {
  /** Conecta e devolve a versão do servidor */
  version(credentials: Credentials): Promise<string>
  schema(credentials: Credentials): Promise<SchemaTable[]>
  /** Roda um único comando. Com `readOnly`, o próprio servidor recusa alterações. */
  run(
    credentials: Credentials,
    text: string,
    signal: AbortSignal
  ): Promise<Omit<QueryResult, 'durationMs'>>
}

export const CONNECT_TIMEOUT_MS = 10_000
export const QUERY_TIMEOUT_MS = 60_000

const MAX_CELL = 10_000

export function toCell(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = Buffer.isBuffer(value)
    ? `0x${value.subarray(0, MAX_CELL / 2).toString('hex')}`
    : typeof value === 'object'
      ? JSON.stringify(value)
      : String(value)
  return text.length > MAX_CELL ? `${text.slice(0, MAX_CELL)}…` : text
}

export function tlsOptions(ssl: ConnectionFields['ssl']): { rejectUnauthorized: boolean } | null {
  return ssl === 'off' ? null : { rejectUnauthorized: ssl === 'verify' }
}

interface ColumnRow {
  schema: string
  table: string
  view: boolean
  column: string
  type: string
  pk: boolean
}

export function groupColumns(rows: ColumnRow[]): SchemaTable[] {
  const tables = new Map<string, SchemaTable>()
  for (const row of rows) {
    const key = JSON.stringify([row.schema, row.table])
    let table = tables.get(key)
    if (!table) {
      table = {
        schema: row.schema,
        name: row.table,
        type: row.view ? 'view' : 'table',
        columns: []
      }
      tables.set(key, table)
    }
    table.columns.push({ name: row.column, type: row.type, primaryKey: row.pk })
  }
  return [...tables.values()]
}
