import type { DatabaseId } from './types'

/** 'insecure' criptografa, mas aceita qualquer certificado */
export type SslMode = 'off' | 'verify' | 'insecure'

export interface ConnectionFields {
  name: string
  kind: DatabaseId
  host: string
  port: number
  user: string
  database: string
  ssl: SslMode
  readOnly: boolean
}

export interface Connection extends ConnectionFields {
  id: string
  projectId: string
  /** false quando a senha só vale até fechar o app */
  passwordSaved: boolean
}

export interface ConnectionInput extends ConnectionFields {
  /** Ausente ao criar */
  id?: string
  projectId: string
  /** Ausente mantém a senha que já estava salva */
  password?: string
}

export type ConnectionSuggestion = ConnectionFields & { password: string }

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
