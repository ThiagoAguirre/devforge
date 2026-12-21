import { LOCAL } from '../../../../shared/workspace'
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import type { NewProjectInput, Project } from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import type { ProjectRepository } from '../domain/project-repository'
import { scaffoldFiles } from '../domain/scaffold'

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

  async create(input: NewProjectInput): Promise<Project> {
    const path = resolve(input.parentPath, input.name)
    const existing = await readdir(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return []
      throw new UserError(`Não consegui usar a pasta ${path}.`)
    })
    if (existing.length > 0) {
      throw new UserError(`A pasta ${path} já existe e não está vazia. Escolha outro nome.`)
    }

    try {
      await mkdir(path, { recursive: true })
      for (const [file, content] of Object.entries(scaffoldFiles(input))) {
        // 'wx' nunca sobrescreve um arquivo existente
        await writeFile(join(path, file), content, { flag: 'wx' })
      }
    } catch (error) {
      throw new UserError(`Não consegui criar os arquivos em ${path}: ${(error as Error).message}`)
    }
    return this.register(path, input.name, input.description, input.agent)
  }

  async openFolder(folder: string): Promise<Project> {
    const path = resolve(folder)
    const info = await stat(path).catch(() => null)
    if (!info?.isDirectory()) throw new UserError('Essa pasta não existe mais.')
    return this.register(path, basename(path) || path, '', null)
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

  private register(
    path: string,
    name: string,
    description: string,
    agent: Project['agent']
  ): Project {
    const known = this.repository.findByPath(path)
    if (known) return known
    const now = new Date().toISOString()
    const project: Project = {
      id: randomUUID(),
      name,
      path,
      description,
      agent,
      createdAt: now,
      lastOpenedAt: now
    }
    this.repository.add(project)
    return project
  }
}
