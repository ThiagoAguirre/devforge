import { safeStorage } from 'electron'
import type { HttpCollection, SavedHttpCollection } from '../../../../shared/http'
import { UserError } from '../../../core/errors'
import type { SettingsStore } from '../../settings/infra/settings-store'

const KEY = 'http'

/** Requisições salvas, cifradas pelo cofre do sistema como as senhas das conexões. */
export class HttpStore {
  /** Sem cofre, a lista vale só até fechar o app */
  private readonly session = new Map<string, HttpCollection>()

  constructor(private readonly settings: SettingsStore) {}

  read(scope: string): SavedHttpCollection {
    const saved = safeStorage.isEncryptionAvailable()
    const inSession = this.session.get(scope)
    if (inSession) return { ...inSession, saved }
    const sealed = this.settings.get<string>(scope, KEY)
    if (!sealed) return { requests: [], variables: [], saved }
    try {
      return { ...JSON.parse(safeStorage.decryptString(Buffer.from(sealed, 'base64'))), saved }
    } catch {
      throw new UserError('Não consegui abrir as requisições salvas: o cofre do sistema mudou.')
    }
  }

  save(scope: string, collection: HttpCollection): void {
    if (!safeStorage.isEncryptionAvailable()) {
      this.session.set(scope, collection)
      return
    }
    const sealed = safeStorage.encryptString(JSON.stringify(collection))
    this.settings.set(scope, KEY, sealed.toString('base64'))
  }

  forget(scope: string): void {
    this.session.delete(scope)
  }
}
