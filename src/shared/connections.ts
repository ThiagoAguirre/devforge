import type { AwsSettings } from './aws'
import type { DatabaseFields } from './database'
import type { KafkaServer } from './kafka'

export type KafkaFields = { name: string; kind: 'kafka' } & KafkaServer
export type AwsFields = { name: string; kind: 'aws' } & AwsSettings
export type ConnectionFields = DatabaseFields | KafkaFields | AwsFields
export type ConnectionKind = ConnectionFields['kind']

interface Saved {
  id: string
  /** null quando a conexão não é de nenhum projeto */
  projectId: string | null
  /** false quando a senha só vale até fechar o app */
  passwordSaved: boolean
}

export type DatabaseConnection = DatabaseFields & Saved
export type Connection = ConnectionFields & Saved

export type ConnectionInput = ConnectionFields & {
  /** Ausente ao criar */
  id?: string
  projectId: string | null
  /** Só para bancos e Kafka. Ausente mantém a senha que já estava salva */
  password?: string
}

export const CONNECTION_KINDS: { id: ConnectionKind; label: string }[] = [
  { id: 'postgres', label: 'PostgreSQL' },
  { id: 'mysql', label: 'MySQL' },
  { id: 'mongo', label: 'MongoDB' },
  { id: 'kafka', label: 'Kafka' },
  { id: 'aws', label: 'AWS' }
]

export const isDatabase = <T extends { kind: ConnectionKind }>(
  connection: T
): connection is Extract<T, { kind: DatabaseFields['kind'] }> =>
  connection.kind !== 'kafka' && connection.kind !== 'aws'

export const usesPassword = (fields: ConnectionFields): boolean =>
  isDatabase(fields) || (fields.kind === 'kafka' && fields.login !== 'none')
