import type { Project } from '../../../../shared/types'

export interface ProjectRepository {
  list(): Project[]
  findById(id: string): Project | null
  findByPath(path: string): Project | null
  add(project: Project): void
  move(id: string, path: string, name: string): void
  touch(id: string, openedAt: string): void
  remove(id: string): void
}
