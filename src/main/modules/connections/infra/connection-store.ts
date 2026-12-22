import type { DatabaseSync } from 'node:sqlite'
import type { Connection, ConnectionFields } from '../../../../shared/connections'
import { PLAIN_KAFKA } from '../../../../shared/kafka'
import { UserError } from '../../../core/errors'
import { hasVault, seal, unseal } from '../../../core/vault'

interface Row {
  id: string
  project_id: string | null
  fields: string
  password: Uint8Array | null
}

/** Conexões salvas. A senha é cifrada pelo cofre do sistema e nunca volta para a tela. */
export class ConnectionStore {
  /** Senhas que não puderam ser cifradas: valem só até fechar o app */
  private readonly sessionPasswords = new Map<string, string>()

  constructor(private readonly db: DatabaseSync) {}

  list(): Connection[] {
    const rows = this.db.prepare('SELECT * FROM connections ORDER BY rowid').all()
    return (rows as unknown as Row[]).map(toConnection)
  }

  find(id: string): Connection | null {
    const row = this.row(id)
    return row ? toConnection(row) : null
  }

  async password(id: string): Promise<string> {
    const inSession = this.sessionPasswords.get(id)
    if (inSession !== undefined) return inSession
    const sealed = this.row(id)?.password
    if (!sealed) {
      throw new UserError(
        (await hasVault())
          ? 'Esta conexão está sem senha. Clique em Editar e digite.'
          : 'A senha não ficou salva porque este computador não tem um cofre de senhas. Clique em Editar e digite de novo.'
      )
    }
    try {
      return await unseal(sealed)
    } catch {
      throw new UserError('Não consegui ler a senha salva. Clique em Editar e digite de novo.')
    }
  }

  /** `password` é null nas conexões que não usam senha, como AWS. */
  async save(
    id: string,
    projectId: string | null,
    fields: ConnectionFields,
    password: string | null
  ): Promise<Connection> {
    const sealed = password === null ? null : await seal(password)
    return this.write(id, projectId, fields, password, sealed)
  }

  /** Grava de uma vez, para caber em uma transação. `sealed` é a senha já cifrada. */
  write(
    id: string,
    projectId: string | null,
    fields: ConnectionFields,
    password: string | null,
    sealed: Uint8Array | null
  ): Connection {
    this.sessionPasswords.delete(id)
    if (password !== null && !sealed) this.sessionPasswords.set(id, password)
    this.db
      .prepare(
        `INSERT INTO connections (id, project_id, fields, password) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET fields = excluded.fields, password = excluded.password`
      )
      .run(id, projectId, JSON.stringify(fields), sealed)
    return this.find(id)!
  }

  remove(id: string): void {
    this.sessionPasswords.delete(id)
    this.db.prepare('DELETE FROM connections WHERE id = ?').run(id)
  }

  private row(id: string): Row | undefined {
    return this.db.prepare('SELECT * FROM connections WHERE id = ?').get(id) as unknown as
      Row | undefined
  }
}

/** Conexões Kafka antigas só tinham o endereço. */
const withDefaults = (fields: ConnectionFields): ConnectionFields =>
  fields.kind === 'kafka' ? { ...PLAIN_KAFKA, ...fields } : fields

const toConnection = (row: Row): Connection => ({
  ...withDefaults(JSON.parse(row.fields) as ConnectionFields),
  id: row.id,
  projectId: row.project_id,
  passwordSaved: row.password !== null
})
