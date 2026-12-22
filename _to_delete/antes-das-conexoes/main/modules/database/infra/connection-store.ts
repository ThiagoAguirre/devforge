import type { DatabaseSync } from 'node:sqlite'
import { safeStorage } from 'electron'
import type { Connection, ConnectionFields } from '../../../../shared/database'
import { UserError } from '../../../core/errors'

interface Row {
  id: string
  project_id: string
  fields: string
  password: Uint8Array | null
}

/** Conexões salvas. A senha é cifrada pelo cofre do sistema e nunca volta para a tela. */
export class ConnectionStore {
  /** Senhas que não puderam ser cifradas: valem só até fechar o app */
  private readonly sessionPasswords = new Map<string, string>()

  constructor(private readonly db: DatabaseSync) {}

  all(): Connection[] {
    const rows = this.db.prepare('SELECT * FROM connections ORDER BY rowid DESC').all()
    return (rows as unknown as Row[]).map(toConnection)
  }

  list(projectId: string): Connection[] {
    const rows = this.db
      .prepare('SELECT * FROM connections WHERE project_id = ? ORDER BY rowid')
      .all(projectId)
    return (rows as unknown as Row[]).map(toConnection)
  }

  find(id: string): Connection | null {
    const row = this.row(id)
    return row ? toConnection(row) : null
  }

  password(id: string): string {
    const inSession = this.sessionPasswords.get(id)
    if (inSession !== undefined) return inSession
    const sealed = this.row(id)?.password
    if (!sealed) {
      throw new UserError(
        'A senha não ficou salva porque este computador não tem um cofre de senhas. Clique em Editar e digite de novo.'
      )
    }
    try {
      return safeStorage.decryptString(Buffer.from(sealed))
    } catch {
      throw new UserError('Não consegui ler a senha salva. Clique em Editar e digite de novo.')
    }
  }

  save(id: string, projectId: string, fields: ConnectionFields, password: string): Connection {
    const canSeal = safeStorage.isEncryptionAvailable()
    if (canSeal) this.sessionPasswords.delete(id)
    else this.sessionPasswords.set(id, password)
    this.db
      .prepare(
        `INSERT INTO connections (id, project_id, fields, password) VALUES (?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET fields = excluded.fields, password = excluded.password`
      )
      .run(
        id,
        projectId,
        JSON.stringify(fields),
        canSeal ? safeStorage.encryptString(password) : null
      )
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

const toConnection = (row: Row): Connection => ({
  ...(JSON.parse(row.fields) as ConnectionFields),
  id: row.id,
  projectId: row.project_id,
  passwordSaved: row.password !== null
})
