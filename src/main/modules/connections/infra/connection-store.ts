import type { DatabaseSync } from 'node:sqlite'
import { safeStorage } from 'electron'
import type { Connection, ConnectionFields } from '../../../../shared/connections'
import { UserError } from '../../../core/errors'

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
        'A senha não ficou salva porque este computador não tem um cofre de senhas. Clique em Editar e digite de novo.'
      )
    }
    try {
      return (await safeStorage.decryptStringAsync(Buffer.from(sealed))).result
    } catch {
      throw new UserError('Não consegui ler a senha salva. Clique em Editar e digite de novo.')
    }
  }

  /** `password` é null nas conexões que não usam senha, como Kafka e AWS. */
  async save(
    id: string,
    projectId: string | null,
    fields: ConnectionFields,
    password: string | null
  ): Promise<Connection> {
    const sealed = password === null ? null : await seal(password)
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

/** Cifra a senha no cofre do sistema, ou devolve null se não houver um cofre de verdade. */
async function seal(password: string): Promise<Buffer | null> {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return null
  const sealed = await safeStorage.encryptStringAsync(password)
  // No Linux sem cofre, o Electron cifra com uma chave fixa e pública, marcada como v10
  const fixedKey = process.platform === 'linux' && sealed.subarray(0, 3).toString() === 'v10'
  return fixedKey ? null : sealed
}

const toConnection = (row: Row): Connection => ({
  ...(JSON.parse(row.fields) as ConnectionFields),
  id: row.id,
  projectId: row.project_id,
  passwordSaved: row.password !== null
})
