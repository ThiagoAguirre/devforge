import type { DatabaseId } from './types'

/** 'insecure' criptografa, mas aceita qualquer certificado */
export type SslMode = 'off' | 'verify' | 'insecure'

export interface DatabaseFields {
  name: string
  kind: DatabaseId
  host: string
  port: number
  user: string
  database: string
  ssl: SslMode
  readOnly: boolean
  /** Só para MongoDB */
  mongo?: MongoOptions
}

export interface MongoOptions {
  /** Endereço mongodb+srv, como o do Atlas: os servidores vêm do DNS */
  srv: boolean
  /** Banco onde o usuário foi criado; vazio usa admin */
  authSource: string
  /** Vazio conecta direto no servidor informado */
  replicaSet: string
}

export type ConnectionSuggestion = DatabaseFields & {
  password: string
  /** Campos que vêm de variáveis, como ${DB_SENHA}, e a pessoa precisa preencher */
  missing: ('user' | 'password' | 'database')[]
}

export interface SchemaTable {
  schema: string
  name: string
  type: 'table' | 'view' | 'collection'
  columns: { name: string; type: string; primaryKey: boolean }[]
  foreignKeys: ForeignKey[]
}

/** As colunas daqui apontam, na mesma ordem, para as de outra tabela */
export interface ForeignKey {
  columns: string[]
  schema: string
  table: string
  references: string[]
}

export type RowValues = Record<string, string | null>

/** Uma alteração feita na tabela. `key` são os valores da chave primária. */
export type RowChange =
  | { type: 'insert'; values: RowValues }
  | { type: 'update'; key: RowValues; values: RowValues }
  | { type: 'delete'; key: RowValues }

export interface FavoriteQuery {
  id: string
  name: string
  text: string
}

export interface QueryResult {
  columns: string[]
  rows: (string | null)[][]
  /** Havia mais linhas do que as mostradas */
  truncated: boolean
  /** Linhas alteradas, quando o comando não devolve resultado */
  affected: number | null
  durationMs: number
}

export const ROW_LIMIT = 500

export const DEFAULT_PORTS: Record<DatabaseId, number> = {
  postgres: 5432,
  mysql: 3306,
  mongo: 27017
}
