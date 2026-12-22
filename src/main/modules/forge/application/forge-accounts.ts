import { safeStorage } from 'electron'
import type { ForgeAccount, ForgeProvider } from '../../../../shared/forge'
import { UserError } from '../../../core/errors'
import { HOME_SCOPE, type SettingsStore } from '../../settings/infra/settings-store'
import type { Forge } from '../domain/forge'
import { createGithub } from '../infra/github'
import { createGitlab } from '../infra/gitlab'

const KEY = 'forge'

interface Entry {
  provider: ForgeProvider
  user: string
  /** Token cifrado pelo cofre do sistema */
  sealed: string | null
}

const connect = (provider: ForgeProvider, host: string, token: string): Forge =>
  provider === 'github' ? createGithub(host, token) : createGitlab(host, token)

/** Uma conta por servidor. */
export class ForgeAccounts {
  /** Tokens que não puderam ser cifrados: valem só até fechar o app */
  private readonly session = new Map<string, string>()

  constructor(private readonly settings: SettingsStore) {}

  list(): ForgeAccount[] {
    return Object.entries(this.entries())
      .filter(([host, entry]) => entry.sealed !== null || this.session.has(host))
      .map(([host, { provider, user, sealed }]) => ({
        host,
        provider,
        user,
        saved: sealed !== null
      }))
  }

  find(host: string): ForgeAccount | null {
    return this.list().find((account) => account.host === host) ?? null
  }

  /** Só guarda depois de o servidor confirmar de quem é o token. */
  async add(host: string, provider: ForgeProvider, token: string): Promise<ForgeAccount> {
    const user = await connect(provider, host, token).user()
    const canSeal = safeStorage.isEncryptionAvailable()
    if (canSeal) this.session.delete(host)
    else this.session.set(host, token)
    const sealed = canSeal ? safeStorage.encryptString(token).toString('base64') : null
    this.settings.set(HOME_SCOPE, KEY, {
      ...this.entries(),
      [host]: { provider, user, sealed } satisfies Entry
    })
    return this.find(host)!
  }

  remove(host: string): void {
    this.session.delete(host)
    const rest = this.entries()
    delete rest[host]
    this.settings.set(HOME_SCOPE, KEY, rest)
  }

  open(host: string): Forge {
    const entry = this.entries()[host]
    const token = this.session.get(host) ?? (entry?.sealed ? this.unseal(entry.sealed) : null)
    if (!entry || !token) throw new UserError(`Conecte sua conta de ${host}.`)
    return connect(entry.provider, host, token)
  }

  private unseal(sealed: string): string {
    try {
      return safeStorage.decryptString(Buffer.from(sealed, 'base64'))
    } catch {
      throw new UserError('Não consegui ler o token salvo. Desconecte a conta e conecte de novo.')
    }
  }

  private entries(): Record<string, Entry> {
    return this.settings.get(HOME_SCOPE, KEY) ?? {}
  }
}
