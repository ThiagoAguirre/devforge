import type { QueryResult, RowChange, SchemaTable } from '../../../../shared/database'
import type { DatabaseId } from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import type { Credentials, DatabaseDriver } from '../domain/driver'
import { changeStatement } from '../domain/row-changes'
import { mongoDriver } from '../infra/mongo-driver'
import { mysqlDriver } from '../infra/mysql-driver'
import { postgresDriver } from '../infra/postgres-driver'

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
  if (
    code === '28P01' ||
    code === 'ER_ACCESS_DENIED_ERROR' ||
    /^(bad auth : )?Authentication failed/i.test(message)
  ) {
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
  if (/self.signed|unable to verify|altnames|certificate has expired/i.test(message)) {
    return new UserError(
      'O certificado do servidor não é reconhecido. Confira o endereço ou, em desenvolvimento, use TLS sem verificar o certificado.'
    )
  }
  if (/MongoServerSelection|ReplicaSetNoPrimary/.test((error as Error).name + message)) {
    return new UserError(
      'O MongoDB não respondeu. Confira o endereço e o TLS. No Atlas, confira também se o seu IP está liberado em Network Access.'
    )
  }
  if (/multiple commands into a prepared/.test(message)) {
    return new UserError('Rode um comando por vez: selecione só o trecho que quer executar.')
  }
  return new UserError(message || code || 'O banco devolveu um erro sem descrição.')
}

/** Conversa com os bancos. Quem chama já traz a conexão e a senha. */
export class DatabaseService {
  version(credentials: Credentials): Promise<string> {
    return orExplain(DRIVERS[credentials.kind].version(credentials))
  }

  schema(credentials: Credentials): Promise<SchemaTable[]> {
    return orExplain(DRIVERS[credentials.kind].schema(credentials))
  }

  async applyChanges(
    credentials: Credentials,
    table: { schema: string; name: string },
    changes: RowChange[]
  ): Promise<void> {
    const { kind, readOnly } = credentials
    if (readOnly) throw new UserError('Esta conexão é somente leitura.')
    const driver = DRIVERS[kind]
    if (kind === 'mongo' || !driver.apply) {
      throw new UserError('No MongoDB o DevForge só lê os dados.')
    }
    const statements = changes.map((change) => changeStatement(kind, table, change))
    await orExplain(driver.apply(credentials, statements))
  }

  async run(credentials: Credentials, text: string, signal: AbortSignal): Promise<QueryResult> {
    const startedAt = performance.now()
    // O driver pode recusar o texto antes de conectar, por isso a chamada fica dentro do async
    const result = await orExplain(
      (async () => DRIVERS[credentials.kind].run(credentials, text, signal))()
    )
    return { ...result, durationMs: Math.round(performance.now() - startedAt) }
  }
}

async function orExplain<T>(action: Promise<T>): Promise<T> {
  try {
    return await action
  } catch (error) {
    throw explain(error)
  }
}
