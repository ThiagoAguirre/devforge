import type { DatabaseSync } from 'node:sqlite'

/** Escopo das preferências que não são de nenhum projeto. */
export const HOME_SCOPE = 'home'

/** Preferências em JSON, separadas por escopo: um projeto ou a tela inicial. */
export class SettingsStore {
  constructor(private readonly db: DatabaseSync) {}

  get<T>(scope: string, key: string): T | null {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE scope = ? AND key = ?')
      .get(scope, key) as { value: string } | undefined
    return row ? JSON.parse(row.value) : null
  }

  set(scope: string, key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO settings (scope, key, value) VALUES (?, ?, ?)
         ON CONFLICT (scope, key) DO UPDATE SET value = excluded.value`
      )
      .run(scope, key, JSON.stringify(value))
  }

  clear(scope: string): void {
    this.db.prepare('DELETE FROM settings WHERE scope = ?').run(scope)
  }
}
