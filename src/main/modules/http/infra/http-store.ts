import type { HttpCollection, SavedHttpCollection } from '../../../../shared/http'
import { UserError } from '../../../core/errors'
import { hasVault, seal, unseal } from '../../../core/vault'
import type { SettingsStore } from '../../settings/infra/settings-store'

const KEY = 'http'

/** Requisições salvas, cifradas pelo cofre do sistema como as senhas das conexões. */
export class HttpStore {
  /** Sem cofre, a lista vale só até fechar o app */
  private readonly session = new Map<string, HttpCollection>()
  /** Cifrar leva um instante; em fila, uma versão antiga nunca chega depois da nova */
  private queue: Promise<void> = Promise.resolve()

  constructor(private readonly settings: SettingsStore) {}

  async read(scope: string): Promise<SavedHttpCollection> {
    const saved = await hasVault()
    await this.queue
    const inSession = this.session.get(scope)
    if (inSession) return { ...inSession, saved }
    const sealed = this.settings.get<string>(scope, KEY)
    if (!sealed) return { requests: [], variables: [], saved }
    try {
      return { ...JSON.parse(await unseal(Buffer.from(sealed, 'base64'))), saved }
    } catch {
      throw new UserError('Não consegui abrir as requisições salvas: o cofre do sistema mudou.')
    }
  }

  save(scope: string, collection: HttpCollection): Promise<void> {
    const saving = this.queue.then(async () =>
      this.write(scope, collection, await seal(JSON.stringify(collection)))
    )
    // Uma falha chega a quem pediu, sem travar as próximas
    this.queue = saving.catch(() => {})
    return saving
  }

  /** Grava de uma vez, para caber em uma transação. `sealed` é a lista já cifrada. */
  write(scope: string, collection: HttpCollection, sealed: Buffer | null): void {
    if (!sealed) {
      this.session.set(scope, collection)
      return
    }
    this.session.delete(scope)
    this.settings.set(scope, KEY, sealed.toString('base64'))
  }

  forget(scope: string): void {
    this.session.delete(scope)
  }
}
