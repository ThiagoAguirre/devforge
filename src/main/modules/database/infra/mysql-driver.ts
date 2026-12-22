import { createConnection, type Connection, type FieldPacket, type ResultSetHeader } from 'mysql2'
import { ROW_LIMIT, type QueryResult } from '../../../../shared/database'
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
  SELECT c.TABLE_SCHEMA AS \`schema\`, c.TABLE_NAME AS \`table\`, t.TABLE_TYPE <> 'BASE TABLE' AS \`view\`,
         c.COLUMN_NAME AS \`column\`, c.COLUMN_TYPE AS \`type\`, c.COLUMN_KEY = 'PRI' AS \`pk\`
  FROM information_schema.COLUMNS c
  JOIN information_schema.TABLES t USING (TABLE_SCHEMA, TABLE_NAME)
  WHERE c.TABLE_SCHEMA NOT IN ('information_schema', 'mysql', 'performance_schema', 'sys')
    AND (? = '' OR c.TABLE_SCHEMA = ?)
  ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION`

const FOREIGN_KEYS_SQL = `
  SELECT CONSTRAINT_NAME AS \`constraint\`, TABLE_SCHEMA AS \`schema\`, TABLE_NAME AS \`table\`,
         COLUMN_NAME AS \`column\`, REFERENCED_TABLE_SCHEMA AS targetSchema,
         REFERENCED_TABLE_NAME AS targetTable, REFERENCED_COLUMN_NAME AS targetColumn
  FROM information_schema.KEY_COLUMN_USAGE
  WHERE REFERENCED_TABLE_NAME IS NOT NULL AND (? = '' OR TABLE_SCHEMA = ?)
  ORDER BY TABLE_SCHEMA, TABLE_NAME, CONSTRAINT_NAME, ORDINAL_POSITION`

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])
/** Conjunto de caracteres que o MySQL usa para dados binários */
const BINARY_CHARSET = 63
/** BLOBs, BINARY e VARBINARY, BIT e GEOMETRY no protocolo do MySQL */
const BYTE_TYPES = new Set([16, 249, 250, 251, 252, 253, 254, 255])

/** Texto exato do servidor, ou os bytes quando a coluna é binária. */
function decode(value: Buffer | null, field: FieldPacket): string | null {
  if (value === null) return null
  const binary =
    field.characterSet === BINARY_CHARSET && BYTE_TYPES.has(field.columnType ?? field.type ?? 0)
  return toCell(binary ? value : value.toString('utf8'))
}

async function connect(c: Credentials): Promise<Connection> {
  const connection = createConnection({
    host: c.host,
    port: c.port,
    user: c.user,
    password: c.password,
    database: c.database || undefined,
    ssl: tlsOptions(c.ssl) ?? undefined,
    connectTimeout: CONNECT_TIMEOUT_MS,
    // Sem TLS, o MySQL 8 só aceita a senha cifrada com a chave do servidor. Pedir essa chave
    // pela rede é seguro só neste computador; para fora, é preciso ligar o TLS.
    allowPublicKeyRetrieval: LOCAL_HOSTS.has(c.host.toLowerCase()),
    // Um comando por vez, também para não escapar da transação somente leitura
    multipleStatements: false
  })
  await new Promise<void>((done, fail) =>
    connection.connect((error) => (error ? fail(error) : done()))
  )
  connection.on('error', () => {})
  return connection
}

const query = <T>(connection: Connection, sql: string, values: unknown[] = []): Promise<T> =>
  new Promise((done, fail) =>
    connection.query(sql, values, (error, rows) => (error ? fail(error) : done(rows as T)))
  )

async function kill(c: Credentials, threadId: number): Promise<void> {
  const connection = await connect(c)
  try {
    await query(connection, `KILL ${threadId}`)
  } finally {
    connection.destroy()
  }
}

export const mysqlDriver: DatabaseDriver = {
  async version(c) {
    const connection = await connect(c)
    try {
      const [row] = await query<{ version: string }[]>(connection, 'SELECT VERSION() AS version')
      return `${/mariadb/i.test(row.version) ? 'MariaDB' : 'MySQL'} ${row.version}`
    } finally {
      connection.destroy()
    }
  },

  async schema(c) {
    const connection = await connect(c)
    try {
      const rows = await query<Parameters<typeof groupColumns>[0]>(connection, SCHEMA_SQL, [
        c.database,
        c.database
      ])
      const tables = groupColumns(
        rows.map((r) => ({ ...r, view: Boolean(r.view), pk: Boolean(r.pk) }))
      )
      const keys = await query<Parameters<typeof withForeignKeys>[1]>(
        connection,
        FOREIGN_KEYS_SQL,
        [c.database, c.database]
      )
      return withForeignKeys(tables, keys)
    } finally {
      connection.destroy()
    }
  },

  async apply(c, statements) {
    const connection = await connect(c)
    try {
      // Se algo falhar, fechar a conexão sem COMMIT desfaz tudo
      await query(connection, 'START TRANSACTION')
      for (const { sql, values } of statements) {
        const result = await query<ResultSetHeader>(connection, sql, values)
        if (result.affectedRows !== 1) throw lostRow()
      }
      await query(connection, 'COMMIT')
    } finally {
      connection.destroy()
    }
  },

  async run(c, text, signal): Promise<Omit<QueryResult, 'durationMs'>> {
    const connection = await connect(c)
    let finished = false
    const stopServer = (): void => {
      if (!finished) void kill(c, connection.threadId!).catch(() => {})
    }
    const timer = setTimeout(stopServer, QUERY_TIMEOUT_MS)
    signal.addEventListener('abort', stopServer, { once: true })
    try {
      signal.throwIfAborted()
      if (c.readOnly) {
        await query(connection, 'SET SESSION TRANSACTION READ ONLY')
        await query(connection, 'START TRANSACTION READ ONLY')
      }
      return await new Promise((done, fail) => {
        let fields: FieldPacket[] = []
        const rows: (string | null)[][] = []
        const finish = (affected: number | null): void =>
          done({
            columns: fields.map((field) => field.name),
            rows: rows.slice(0, ROW_LIMIT),
            truncated: rows.length > ROW_LIMIT,
            affected
          })
        const request = connection.query({
          sql: text,
          rowsAsArray: true,
          typeCast: (field) => field.buffer()
        })
        request.on('error', fail)
        // Quando a conexão cai no meio da consulta, o aviso chega só por aqui
        connection.on('error', fail)
        connection.on('end', () => fail(new Error('A conexão com o banco foi encerrada.')))
        request.on('fields', (packets: FieldPacket[] | undefined) => {
          if (packets) fields = packets
        })
        request.on('result', (row: unknown[] | ResultSetHeader) => {
          if (!Array.isArray(row)) return finish(row.affectedRows)
          if (rows.length > ROW_LIMIT) return
          rows.push(row.map((value, i) => decode(value as Buffer | null, fields[i])))
          // Já tem o suficiente: não espera o servidor mandar o resto
          if (rows.length > ROW_LIMIT) {
            finish(null)
            stopServer()
          }
        })
        request.on('end', () => finish(null))
      })
    } finally {
      finished = true
      clearTimeout(timer)
      signal.removeEventListener('abort', stopServer)
      connection.destroy()
    }
  }
}
