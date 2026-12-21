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
