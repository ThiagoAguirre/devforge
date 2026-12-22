import type { DatabaseSync } from 'node:sqlite'
import type { AgentId, Project } from '../../../../shared/types'
import type { ProjectRepository } from '../domain/project-repository'

interface Row {
  id: string
  name: string
  path: string
  description: string
  agent: AgentId | null
  created_at: string
  last_opened_at: string
}

const toProject = (row: Row): Project => ({
  id: row.id,
  name: row.name,
  path: row.path,
  description: row.description,
  agent: row.agent,
  createdAt: row.created_at,
  lastOpenedAt: row.last_opened_at
})

export class SqliteProjectRepository implements ProjectRepository {
  constructor(private readonly db: DatabaseSync) {}

  list(): Project[] {
    const rows = this.db.prepare('SELECT * FROM projects ORDER BY last_opened_at DESC').all()
    return (rows as unknown as Row[]).map(toProject)
  }

  findById(id: string): Project | null {
    const row = this.db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
    return row ? toProject(row as unknown as Row) : null
  }

  findByPath(path: string): Project | null {
    const row = this.db.prepare('SELECT * FROM projects WHERE path = ?').get(path)
    return row ? toProject(row as unknown as Row) : null
  }

  add(project: Project): void {
    this.db
      .prepare(
        `INSERT INTO projects (id, name, path, description, agent, created_at, last_opened_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        project.id,
        project.name,
        project.path,
        project.description,
        project.agent,
        project.createdAt,
        project.lastOpenedAt
      )
  }

  move(id: string, path: string, name: string): void {
    this.db.prepare('UPDATE projects SET path = ?, name = ? WHERE id = ?').run(path, name, id)
  }

  touch(id: string, openedAt: string): void {
    this.db.prepare('UPDATE projects SET last_opened_at = ? WHERE id = ?').run(openedAt, id)
  }

  remove(id: string): void {
    this.db.prepare('DELETE FROM projects WHERE id = ?').run(id)
  }
}
