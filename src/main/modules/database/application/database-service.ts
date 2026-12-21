import { randomUUID } from 'node:crypto'
import type {
  Connection,
  ConnectionFields,
  ConnectionInput,
  QueryResult,
  SchemaTable
} from '../../../../shared/database'
import type { DatabaseId } from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import type { DatabaseDriver } from '../domain/driver'
import { mongoDriver } from '../infra/mongo-driver'
import { mysqlDriver } from '../infra/mysql-driver'
import { postgresDriver } from '../infra/postgres-driver'
import type { ConnectionStore } from '../infra/connection-store'

const DRIVERS: Record<DatabaseId, DatabaseDriver> = {
  postgres: postgresDriver,
  mysql: mysqlDriver,
  mongo: mongoDriver
}

/** Mensagens do servidor são úteis para quem está consultando; só traduz as mais comuns. */
function explain(error: unknown): UserError {
  if (error instanceof UserError) return error
  const { code, message } = error as { code?: string; message: string }
  if (code === 'ECONNREFUSED') return new UserError('Conexão recusada. O banco está rodando?')
  if (code === 'ENOTFOUND') return new UserError('Não encontrei esse servidor. Confira o endereço.')
  if (code === '28P01' || code === 'ER_ACCESS_DENIED_ERROR') {
    return new UserError('Usuário ou senha incorretos.')
  }
  if (code === 'PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED') {
    return new UserError('Este servidor exige conexão criptografada. Ligue o TLS na conexão.')
  }
  if (code === '25006' || code === 'ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION') {
    return new UserError(
      'Esta conexão é somente leitura. Para alterar dados, edite a conexão e desmarque essa opção.'
    )
  }
  if (/multiple commands into a prepared/.test(message)) {
    return new UserError('Rode um comando por vez: selecione só o trecho que quer executar.')
  }
  return new UserError(message || code || 'O banco devolveu um erro sem descrição.')
}

export class DatabaseService {
  constructor(private readonly store: ConnectionStore) {}

  all(): Connection[] {
    return this.store.all()
  }

  list(projectId: string): Connection[] {
    return this.store.list(projectId)
  }

  get(id: string): Connection {
    const connection = this.store.find(id)
    if (!connection) throw new UserError('Essa conexão não existe mais.')
    return connection
  }

  save(input: ConnectionInput): Connection {
    if (input.id && this.get(input.id).projectId !== input.projectId) {
      throw new UserError('Essa conexão é de outro projeto.')
    }
    const id = input.id ?? randomUUID()
    return this.store.save(id, input.projectId, fieldsOf(input), this.passwordFor(input))
  }

  remove(id: string): void {
    this.store.remove(id)
  }

  async test(input: ConnectionInput): Promise<string> {
    const credentials = { ...fieldsOf(input), password: this.passwordFor(input) }
    try {
      return await DRIVERS[input.kind].version(credentials)
    } catch (error) {
      throw explain(error)
    }
  }

  async schema(id: string): Promise<SchemaTable[]> {
    const connection = this.get(id)
    try {
      return await DRIVERS[connection.kind].schema({
        ...connection,
        password: this.store.password(id)
      })
    } catch (error) {
      throw explain(error)
    }
  }

  async run(id: string, text: string, signal: AbortSignal): Promise<QueryResult> {
    const connection = this.get(id)
    const startedAt = performance.now()
    try {
      const result = await DRIVERS[connection.kind].run(
        { ...connection, password: this.store.password(id) },
        text,
        signal
      )
      return { ...result, durationMs: Math.round(performance.now() - startedAt) }
    } catch (error) {
      throw explain(error)
    }
  }

  private passwordFor(input: ConnectionInput): string {
    return input.password ?? (input.id ? this.store.password(input.id) : '')
  }
}

const fieldsOf = (input: ConnectionInput): ConnectionFields => ({
  name: input.name,
  kind: input.kind,
  host: input.host,
  port: input.port,
  user: input.user,
  database: input.database,
  ssl: input.ssl,
  readOnly: input.readOnly
})
