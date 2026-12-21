import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseDocument } from 'yaml'
import { UserError } from '../../../core/errors'
import { parseCompose } from '../../docker/domain/compose'
import { readComposeFile } from '../../docker/infra/compose-reader'

export const LOCAL_BROKER = 'localhost:9092'

// Um broker só, sem senha: para desenvolver, nunca para produção. O computador usa
// localhost:9092 e os outros containers usam kafka:29092.
const KAFKA_SERVICE = {
  image: 'apache/kafka:4.1.0',
  restart: 'unless-stopped',
  ports: ['127.0.0.1:9092:9092'],
  environment: {
    KAFKA_NODE_ID: 1,
    KAFKA_PROCESS_ROLES: 'broker,controller',
    KAFKA_LISTENERS: 'HOST://:9092,DOCKER://:29092,CONTROLLER://:9093',
    KAFKA_ADVERTISED_LISTENERS: 'HOST://localhost:9092,DOCKER://kafka:29092',
    KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: 'HOST:PLAINTEXT,DOCKER:PLAINTEXT,CONTROLLER:PLAINTEXT',
    KAFKA_INTER_BROKER_LISTENER_NAME: 'DOCKER',
    KAFKA_CONTROLLER_LISTENER_NAMES: 'CONTROLLER',
    KAFKA_CONTROLLER_QUORUM_VOTERS: '1@localhost:9093',
    KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1,
    KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: 1,
    KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: 1,
    KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: 0
  }
}

const isKafka = (image: string | null): boolean => /kafka|redpanda/i.test(image ?? '')

/** Endereço do Kafka no Docker Compose do projeto, se houver. */
export async function detectBroker(projectPath: string): Promise<string | null> {
  const compose = await readComposeFile(projectPath)
  if (!compose) return null
  try {
    const service = parseCompose(compose.source).find(
      (item) => isKafka(item.image) && item.ports.length > 0 && !/ui|manager/i.test(item.name)
    )
    if (!service) return null
    return `localhost:${service.ports.includes('9092') ? '9092' : service.ports[0]}`
  } catch {
    return null
  }
}

export function withKafka(source: string): string {
  // parseDocument preserva os comentários e a formatação da pessoa
  const document = parseDocument(source)
  if (document.errors.length > 0) {
    throw new UserError('O arquivo do Docker Compose tem um erro de sintaxe. Corrija antes.')
  }
  if (document.hasIn(['services', 'kafka'])) {
    throw new UserError('O Docker Compose deste projeto já tem um serviço chamado kafka.')
  }
  document.setIn(['services', 'kafka'], document.createNode(KAFKA_SERVICE))
  return document.toString({ lineWidth: 0 })
}

export async function addKafkaToCompose(projectPath: string): Promise<string> {
  const compose = await readComposeFile(projectPath)
  const file = compose?.file ?? 'docker-compose.yml'
  await writeFile(join(projectPath, file), withKafka(compose?.source ?? 'services: {}\n'))
  return file
}
