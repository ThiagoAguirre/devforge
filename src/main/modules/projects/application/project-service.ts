import { LOCAL } from '../../../../shared/workspace'
import { randomUUID } from 'node:crypto'
import { stat } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import type { Project } from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import type { ProjectRepository } from '../domain/project-repository'

export class ProjectService {
  private lastProjectId?: string
  constructor(private readonly repository: ProjectRepository) {}

  list(): Project[] {
    return this.repository.list().filter((project) => project.id !== LOCAL)
  }

  get(id: string): Project {
    const project = this.repository.findById(id)
    if (!project || id === LOCAL) throw new UserError('Esse projeto não está mais na lista.')
    return project
  }

  /** Cria o projeto da pasta, ou devolve o que já existe nela. */
  async openFolder(folder: string): Promise<Project> {
    const path = await existingFolder(folder)
    const known = this.repository.findByPath(path)
    if (known) return known
    const now = new Date().toISOString()
    const project: Project = {
      id: randomUUID(),
      name: basename(path) || path,
      path,
      description: '',
      agent: null,
      createdAt: now,
      lastOpenedAt: now
    }
    this.repository.add(project)
    return project
  }

  async changeFolder(id: string, folder: string): Promise<Project> {
    const path = await existingFolder(folder)
    const other = this.repository.findByPath(path)
    if (other && other.id !== id) {
      throw new UserError(`Essa pasta já é do projeto "${other.name}".`)
    }
    this.repository.move(id, path, basename(path) || path)
    return this.get(id)
  }

  markOpened(project: Project): void {
    // A visão geral se atualiza sozinha; uma gravação por minuto basta
    if (project.id === this.lastProjectId && Date.now() - Date.parse(project.lastOpenedAt) < 60_000)
      return
    this.lastProjectId = project.id
    this.repository.touch(project.id, new Date().toISOString())
  }

  forget(id: string): void {
    this.repository.remove(id)
  }
}

async function existingFolder(folder: string): Promise<string> {
  const path = resolve(folder)
  const info = await stat(path).catch(() => null)
  if (!info?.isDirectory()) throw new UserError('Essa pasta não existe mais.')
  return path
}
