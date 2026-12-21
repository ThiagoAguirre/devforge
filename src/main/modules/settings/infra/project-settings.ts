import type { DatabaseSync } from 'node:sqlite'

/** Preferências de cada projeto, guardadas como JSON. */
export class ProjectSettings {
  constructor(private readonly db: DatabaseSync) {}

  get<T>(projectId: string, key: string): T | null {
    const row = this.db
      .prepare('SELECT value FROM project_settings WHERE project_id = ? AND key = ?')
      .get(projectId, key) as { value: string } | undefined
    return row ? JSON.parse(row.value) : null
  }

  set(projectId: string, key: string, value: unknown): void {
    this.db
      .prepare(
        `INSERT INTO project_settings (project_id, key, value) VALUES (?, ?, ?)
         ON CONFLICT (project_id, key) DO UPDATE SET value = excluded.value`
      )
      .run(projectId, key, JSON.stringify(value))
  }
}
