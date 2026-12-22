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
