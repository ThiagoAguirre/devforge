import { randomUUID } from 'node:crypto'
import {
  isDatabase,
  usesPassword,
  type Connection,
  type ConnectionFields,
  type ConnectionInput,
  type DatabaseConnection
} from '../../../../shared/connections'
import { UserError } from '../../../core/errors'
import { readAws } from '../../aws/infra/aws-client'
import type { DatabaseService } from '../../database/application/database-service'
import { readOverview, type KafkaAccess } from '../../kafka/infra/kafka-client'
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

  async database(id: string): Promise<{ connection: DatabaseConnection; password: string }> {
    const connection = this.get(id)
    if (!isDatabase(connection)) throw new UserError('Essa conexão não é de um banco de dados.')
    return { connection, password: await this.store.password(id) }
  }

  async kafka(id: string): Promise<KafkaAccess> {
    const connection = this.get(id)
    if (connection.kind !== 'kafka') throw new UserError('Essa conexão não é de um Kafka.')
    return {
      ...connection,
      password: usesPassword(connection) ? await this.store.password(id) : ''
    }
  }

  async save(input: ConnectionInput): Promise<Connection> {
    if (input.id && this.get(input.id).projectId !== input.projectId) {
      throw new UserError('Essa conexão é de outro projeto.')
    }
    const id = input.id ?? randomUUID()
    const password = usesPassword(input) ? await this.passwordFor(input) : null
    return this.store.save(id, input.projectId, fieldsOf(input), password)
  }

  remove(id: string): void {
    this.store.remove(id)
  }

  /** Conecta de verdade e descreve o que encontrou. */
  async test(input: ConnectionInput): Promise<string> {
    if (isDatabase(input)) {
      return this.databases.version({ ...input, password: await this.passwordFor(input) })
    }
    if (input.kind === 'kafka') {
      const { topics } = await readOverview({
        ...input,
        password: usesPassword(input) ? await this.passwordFor(input) : ''
      })
      return `Kafka com ${topics.length} ${topics.length === 1 ? 'tópico' : 'tópicos'}`
    }
    return `conta ${(await readAws(input)).account}`
  }

  private async passwordFor(input: ConnectionInput): Promise<string> {
    return input.password ?? (input.id ? await this.store.password(input.id) : '')
  }
}

function fieldsOf(input: ConnectionInput): ConnectionFields {
  const { name } = input
  if (input.kind === 'kafka') {
    const { kind, brokers, login, user, ssl } = input
    return { name, kind, brokers, login, user, ssl }
  }
  if (input.kind === 'aws') {
    return { name, kind: input.kind, profile: input.profile, region: input.region }
  }
  const { kind, host, port, user, database, ssl, readOnly, mongo } = input
  return {
    ...{ name, kind, host, port, user, database, ssl, readOnly },
    ...(kind === 'mongo' && { mongo })
  }
}
