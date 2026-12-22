import type { DatabaseSync } from 'node:sqlite'
import { stat } from 'node:fs/promises'
import type { z } from 'zod'
import type { BackupCount, BackupSummary } from '../../../../shared/app-backup'
import {
  usesPassword,
  type Connection,
  type ConnectionFields
} from '../../../../shared/connections'
import { UserError } from '../../../core/errors'
import { backupContent } from '../../../ipc/schemas'
import type { DiagramStore } from '../../architecture/application/diagram-store'
import type { ConnectionStore } from '../../connections/infra/connection-store'
import type { HttpStore } from '../../http/infra/http-store'
import type { ProjectRepository } from '../../projects/domain/project-repository'
import { HOME_SCOPE, type SettingsStore } from '../../settings/infra/settings-store'
import { countBy, mergeBy } from '../domain/merge'

type Content = z.infer<typeof backupContent>
type Scope = Content['scopes'][number]

const byId = (item: { id: string }): string => item.id
const byName = (item: { name: string }): string => item.name

/** Servidor de uma conexão: com outro endereço, a senha salva não pode ir junto. */
const addressOf = (fields: ConnectionFields): string =>
  fields.kind === 'kafka'
    ? JSON.stringify([fields.brokers, fields.user, fields.login])
    : fields.kind === 'aws'
      ? ''
      : JSON.stringify([fields.kind, fields.host, fields.port, fields.user])

export class AppBackup {
  constructor(
    private readonly db: DatabaseSync,
    private readonly projects: ProjectRepository,
    private readonly connections: ConnectionStore,
    private readonly settings: SettingsStore,
    private readonly diagrams: DiagramStore,
    private readonly http: HttpStore
  ) {}

  /** `withSecrets` só vale para um arquivo protegido por senha. */
  collect(withSecrets: boolean): Content {
    const projects = this.projects.list()
    const connections = this.connections.list()
    return {
      projects,
      connections: connections.map((connection) => ({
        ...connection,
        passwordSaved: undefined,
        password: withSecrets && usesPassword(connection) ? this.passwordOf(connection) : undefined
      })),
      favorites: connections.flatMap(({ id }) => {
        const items = this.favorites(id)
        return items.length > 0 ? [{ connectionId: id, items }] : []
      }),
      scopes: [null, ...projects.map(byId)].map((projectId) => {
        const scope = projectId ?? HOME_SCOPE
        const http = withSecrets ? this.httpOf(scope) : null
        const read = <T>(key: string): T | undefined =>
          this.settings.get<T>(scope, key) ?? undefined
        return {
          projectId,
          diagrams: this.diagrams.list(scope),
          redis: read('redis.profiles') ?? [],
          checklists: read('checklists') ?? [],
          kafka: read('kafka.source'),
          aws: read('aws'),
          ...(http && { http })
        }
      })
    }
  }

  async summarize(input: unknown): Promise<BackupSummary> {
    const content = this.parse(input)
    const target = this.targets(content)
    const diagrams: BackupCount = { total: 0, existing: 0 }
    const favorites: BackupCount = { total: 0, existing: 0 }
    const requests: BackupCount = { total: 0, existing: 0 }
    const add = (sum: BackupCount, part: BackupCount): void => {
      sum.total += part.total
      sum.existing += part.existing
    }
    for (const scope of content.scopes) {
      const id = target(scope.projectId)
      add(diagrams, countBy(this.diagrams.list(id), scope.diagrams, byId))
      if (scope.http) {
        add(requests, countBy(this.httpOf(id)?.requests ?? [], scope.http.requests, byId))
      }
    }
    for (const { connectionId, items } of content.favorites) {
      add(favorites, countBy(this.favorites(connectionId), items, byId))
    }
    const missingFolders: string[] = []
    for (const { path } of content.projects) {
      const info = await stat(path).catch(() => null)
      if (!info?.isDirectory()) missingFolders.push(path)
    }
    return {
      projects: {
        total: content.projects.length,
        existing: content.projects.filter((project) => this.existingProject(project)).length
      },
      connections: countBy<{ id: string }>(this.connections.list(), content.connections, byId),
      diagrams,
      favorites,
      requests,
      passwords: content.connections.filter((item) => 'password' in item && item.password).length,
      missingFolders
    }
  }

  /** Tudo ou nada. Nada do que existe aqui é apagado; `replace` troca o que está nos dois lados. */
  restore(input: unknown, replace: boolean): void {
    const content = this.parse(input)
    this.db.exec('BEGIN')
    try {
      for (const project of content.projects) {
        if (!this.existingProject(project)) this.projects.add(project)
      }
      const target = this.targets(content)
      for (const connection of content.connections)
        this.restoreConnection(connection, target, replace)
      const known = new Set(this.connections.list().map(byId))
      for (const { connectionId, items } of content.favorites) {
        if (!known.has(connectionId)) continue
        this.settings.set(
          `connection:${connectionId}`,
          'favorites',
          mergeBy(this.favorites(connectionId), items, byId, replace)
        )
      }
      for (const scope of content.scopes) this.restoreScope(target(scope.projectId), scope, replace)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private restoreConnection(
    input: Content['connections'][number],
    target: (projectId: string | null) => string,
    replace: boolean
  ): void {
    const { id, projectId, ...rest } = input
    const password = 'password' in rest ? rest.password : undefined
    const fields = { ...rest } as ConnectionFields & { password?: string }
    delete fields.password
    const current = this.connections.find(id)
    if (current && !replace) return
    const keep =
      password === undefined &&
      current?.passwordSaved &&
      addressOf(current) === addressOf(fields as ConnectionFields)
        ? this.passwordOf(current)
        : undefined
    this.connections.save(
      id,
      projectId === null ? null : target(projectId),
      fields,
      usesPassword(fields) ? (password ?? keep ?? null) : null
    )
  }

  private restoreScope(scope: string, incoming: Scope, replace: boolean): void {
    const merged = <T>(key: string, items: T[], id: (item: T) => string): void => {
      if (items.length === 0) return
      this.settings.set(
        scope,
        key,
        mergeBy(this.settings.get<T[]>(scope, key) ?? [], items, id, replace)
      )
    }
    if (incoming.diagrams.length > 0) {
      this.diagrams.replaceAll(
        scope,
        mergeBy(this.diagrams.list(scope), incoming.diagrams, byId, replace)
      )
    }
    merged('redis.profiles', incoming.redis, byName)
    merged('checklists', incoming.checklists, (item) => item)
    for (const [key, value] of [
      ['kafka.source', incoming.kafka],
      ['aws', incoming.aws]
    ] as const) {
      if (value && (replace || !this.settings.get(scope, key))) this.settings.set(scope, key, value)
    }
    if (incoming.http) {
      const current = this.http.read(scope)
      this.http.save(scope, {
        requests: mergeBy(current.requests, incoming.http.requests, byId, replace),
        variables: mergeBy(current.variables, incoming.http.variables, byName, replace)
      })
    }
  }

  private parse(input: unknown): Content {
    const result = backupContent.safeParse(input)
    if (!result.success) throw new UserError('O conteúdo deste backup está danificado.')
    return result.data
  }

  /** O mesmo projeto pode ter outro código aqui; a pasta diz que é ele. */
  private existingProject(project: Content['projects'][number]): { id: string } | null {
    return this.projects.findById(project.id) ?? this.projects.findByPath(project.path)
  }

  /** Onde guardar o que é de cada projeto do arquivo. */
  private targets(content: Content): (projectId: string | null) => string {
    const ids = new Map(
      content.projects.map((project) => [
        project.id,
        this.existingProject(project)?.id ?? project.id
      ])
    )
    return (projectId) => (projectId === null ? HOME_SCOPE : (ids.get(projectId) ?? projectId))
  }

  private favorites(connectionId: string): Content['favorites'][number]['items'] {
    return this.settings.get(`connection:${connectionId}`, 'favorites') ?? []
  }

  /** Se o cofre do sistema mudou, a senha não pode mais ser lida e fica de fora. */
  private passwordOf(connection: Connection): string | undefined {
    try {
      return this.connections.password(connection.id)
    } catch {
      return undefined
    }
  }

  private httpOf(scope: string): Scope['http'] | null {
    try {
      const { requests, variables } = this.http.read(scope)
      return requests.length + variables.length > 0 ? { requests, variables } : null
    } catch {
      return null
    }
  }
}
