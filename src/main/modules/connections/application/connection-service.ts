import { randomUUID } from 'node:crypto'
import {
  isDatabase,
  type Connection,
  type ConnectionFields,
  type ConnectionInput,
  type DatabaseConnection
} from '../../../../shared/connections'
import { UserError } from '../../../core/errors'
import { readAws } from '../../aws/infra/aws-client'
import type { DatabaseService } from '../../database/application/database-service'
import { readOverview, splitBrokers } from '../../kafka/infra/kafka-client'
import type { ConnectionStore } from '../infra/connection-store'

export class ConnectionService {
  constructor(
    private readonly store: ConnectionStore,
    private readonly databases: DatabaseService
  ) {}

  list(): Connection[] {
    return this.store.list()
  }

  get(id: string): Connection {
    const connection = this.store.find(id)
    if (!connection) throw new UserError('Essa conexão não existe mais.')
    return connection
  }

  database(id: string): { connection: DatabaseConnection; password: string } {
    const connection = this.get(id)
    if (!isDatabase(connection)) throw new UserError('Essa conexão não é de um banco de dados.')
    return { connection, password: this.store.password(id) }
  }

  save(input: ConnectionInput): Connection {
    if (input.id && this.get(input.id).projectId !== input.projectId) {
      throw new UserError('Essa conexão é de outro projeto.')
    }
    const id = input.id ?? randomUUID()
    const password = isDatabase(input) ? this.passwordFor(input) : null
    return this.store.save(id, input.projectId, fieldsOf(input), password)
  }

  remove(id: string): void {
    this.store.remove(id)
  }

  /** Conecta de verdade e descreve o que encontrou. */
  async test(input: ConnectionInput): Promise<string> {
    if (isDatabase(input)) {
      return this.databases.version({ ...input, password: this.passwordFor(input) })
    }
    if (input.kind === 'kafka') {
      const { topics } = await readOverview(splitBrokers(input.brokers))
      return `Kafka com ${topics.length} ${topics.length === 1 ? 'tópico' : 'tópicos'}`
    }
    return `conta ${(await readAws(input)).account}`
  }

  private passwordFor(input: ConnectionInput): string {
    return input.password ?? (input.id ? this.store.password(input.id) : '')
  }
}

function fieldsOf(input: ConnectionInput): ConnectionFields {
  const { name } = input
  if (input.kind === 'kafka') return { name, kind: input.kind, brokers: input.brokers }
  if (input.kind === 'aws') {
    return { name, kind: input.kind, profile: input.profile, region: input.region }
  }
  const { kind, host, port, user, database, ssl, readOnly } = input
  return { name, kind, host, port, user, database, ssl, readOnly }
}
