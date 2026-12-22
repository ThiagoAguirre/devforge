import { Client, type ClientConfig, type QueryArrayResult } from 'pg'
import Cursor from 'pg-cursor'
import { ROW_LIMIT, type QueryResult, type SchemaTable } from '../../../../shared/database'
import {
  CONNECT_TIMEOUT_MS,
  groupColumns,
  QUERY_TIMEOUT_MS,
  tlsOptions,
  toCell,
  type Credentials,
  withForeignKeys,
  type DatabaseDriver
} from '../domain/driver'
import { lostRow } from '../domain/row-changes'

const SCHEMA_SQL = `
  SELECT n.nspname AS "schema", c.relname AS "table", c.relkind IN ('v', 'm') AS "view",
         a.attname AS "column", format_type(a.atttypid, a.atttypmod) AS "type",
         EXISTS (SELECT 1 FROM pg_index i
                 WHERE i.indrelid = c.oid AND i.indisprimary AND a.attnum = ANY (i.indkey)) AS "pk"
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
    AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\\_%'
  ORDER BY 1, 2, a.attnum`

const FOREIGN_KEYS_SQL = `
  SELECT k.conname AS "constraint", n.nspname AS "schema", c.relname AS "table",
         a.attname AS "column", tn.nspname AS "targetSchema", t.relname AS "targetTable",
         ta.attname AS "targetColumn"
  FROM pg_constraint k
  JOIN pg_class c ON c.oid = k.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_class t ON t.oid = k.confrelid
  JOIN pg_namespace tn ON tn.oid = t.relnamespace
  CROSS JOIN LATERAL unnest(k.conkey, k.confkey) WITH ORDINALITY AS u(source, target, position)
  JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = u.source
  JOIN pg_attribute ta ON ta.attrelid = t.oid AND ta.attnum = u.target
  WHERE k.contype = 'f' AND k.conparentid = 0
  ORDER BY 2, 3, 1, u.position`

const config = (c: Credentials): ClientConfig => ({
  host: c.host,
  port: c.port,
  user: c.user,
  password: c.password,
  database: c.database,
  ssl: tlsOptions(c.ssl) ?? false,
  connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  statement_timeout: QUERY_TIMEOUT_MS,
  application_name: 'DevForge'
})

async function withClient<T>(c: Credentials, action: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client(config(c))
  // Queda da conexão no meio de uma consulta já rejeita a própria consulta
  client.on('error', () => {})
  try {
    await client.connect()
    return await action(client)
  } finally {
    await client.end().catch(() => {})
  }
}

async function cancelBackend(c: Credentials, pid: number): Promise<void> {
  await withClient(c, (client) => client.query('SELECT pg_cancel_backend($1)', [pid]))
}

export const postgresDriver: DatabaseDriver = {
  version: (c) =>
    withClient(c, async (client) => {
      const { rows } = await client.query('SHOW server_version')
      return `PostgreSQL ${rows[0].server_version}`
    }),

  schema: (c): Promise<SchemaTable[]> =>
    withClient(c, async (client) => {
      const tables = groupColumns((await client.query(SCHEMA_SQL)).rows)
      return withForeignKeys(tables, (await client.query(FOREIGN_KEYS_SQL)).rows)
    }),

  apply: (c, statements) =>
    withClient(c, async (client) => {
      // Se algo falhar, fechar a conexão sem COMMIT desfaz tudo
      await client.query('BEGIN')
      for (const { sql, values } of statements) {
        if ((await client.query(sql, values)).rowCount !== 1) throw lostRow()
      }
      await client.query('COMMIT')
    }),

  run: (c, text, signal): Promise<Omit<QueryResult, 'durationMs'>> =>
    withClient(c, async (client) => {
      const pid = (client as unknown as { processID: number }).processID
      const cancel = (): void => void cancelBackend(c, pid).catch(() => {})
      signal.throwIfAborted()
      signal.addEventListener('abort', cancel, { once: true })
      try {
        // O cursor usa o protocolo estendido, que só aceita um comando por vez. Por isso
        // ninguém escapa da transação somente leitura com "COMMIT; DELETE ...".
        if (c.readOnly) await client.query('BEGIN TRANSACTION READ ONLY')
        const cursor = client.query(
          new Cursor<unknown[]>(text, [], {
            rowMode: 'array',
            // Mostra o texto exato do servidor, sem converter datas nem números grandes
            types: { getTypeParser: () => (value: string) => value } as never
          })
        )
        const [rows, result] = await new Promise<[unknown[][], QueryArrayResult]>((done, fail) =>
          cursor.read(ROW_LIMIT + 1, (error, read, info) =>
            error ? fail(error) : done([read, info as unknown as QueryArrayResult])
          )
        )
        await cursor.close()
        const columns = result.fields.map((field) => field.name)
        return {
          columns,
          rows: rows.slice(0, ROW_LIMIT).map((row) => row.map(toCell)),
          truncated: rows.length > ROW_LIMIT,
          affected: columns.length === 0 ? (result.rowCount ?? 0) : null
        }
      } finally {
        signal.removeEventListener('abort', cancel)
      }
    })
}
