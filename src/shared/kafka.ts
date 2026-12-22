import type { SslMode } from './database'

export const KAFKA_LOGINS = [
  { id: 'none', label: 'Sem senha' },
  { id: 'PLAIN', label: 'PLAIN' },
  { id: 'SCRAM-SHA-256', label: 'SCRAM-SHA-256' },
  { id: 'SCRAM-SHA-512', label: 'SCRAM-SHA-512' }
] as const
export type KafkaLogin = (typeof KAFKA_LOGINS)[number]['id']

export interface KafkaServer {
  brokers: string
  login: KafkaLogin
  user: string
  ssl: SslMode
}

export const PLAIN_KAFKA = { login: 'none', user: '', ssl: 'off' } as const

/** Um endereço sem senha, ou uma conexão salva: a senha dela nunca passa pela tela */
export type KafkaSource = { brokers: string } | { connectionId: string }

export interface KafkaOverview {
  brokers: string[]
  topics: { name: string; partitions: number; messages: string }[]
  groups: { id: string; state: string; lag: string }[]
}

export interface NewKafkaTopic {
  name: string
  partitions: number
}

export interface NewKafkaMessage {
  topic: string
  key: string
  value: string
}

export interface KafkaMessage {
  partition: number
  offset: string
  key: string | null
  value: string | null
  timestamp: string
}
