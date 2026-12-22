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
import type { seal as Seal } from '../../../core/vault'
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
    private readonly http: HttpStore,
    /** Recebido de fora porque o cofre só existe dentro do Electron */
    private readonly seal: typeof Seal
  ) {}

  /** `withSecrets` só vale para um arquivo protegido por senha. */
  async collect(withSecrets: boolean): Promise<Content> {
    const projects = this.projects.list()
    const connections = this.connections.list()
    return {
      projects,
      connections: await Promise.all(
        connections.map(async (connection) => ({
          ...connection,
          passwordSaved: undefined,
          password:
            withSecrets && usesPassword(connection) ? await this.passwordOf(connection) : undefined
        }))
      ),
      favorites: connections.flatMap(({ id }) => {
        const items = this.favorites(id)
        return items.length > 0 ? [{ connectionId: id, items }] : []
      }),
      scopes: await Promise.all(
        [null, ...projects.map(byId)].map(async (projectId) => {
          const scope = projectId ?? HOME_SCOPE
          const http = withSecrets ? await this.httpOf(scope) : null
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
      )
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
        add(requests, countBy((await this.httpOf(id))?.requests ?? [], scope.http.requests, byId))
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
  async restore(input: unknown, replace: boolean): Promise<void> {
    const content = this.parse(input)
    const target = this.targets(content)
    // O cofre responde aos poucos. Cifrar antes deixa a transação sem pausas, onde outra
    // gravação do app poderia entrar e se perder junto.
    const connections = await Promise.all(
      content.connections.map((connection) => this.prepareConnection(connection, target, replace))
    )
    const collections = await Promise.all(
      content.scopes.map((scope) => this.prepareHttp(target(scope.projectId), scope, replace))
    )
    this.db.exec('BEGIN')
    try {
      for (const project of content.projects) {
        if (!this.existingProject(project)) this.projects.add(project)
      }
      for (const write of connections) write?.()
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
      for (const write of collections) write?.()
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  /** Devolve a gravação pronta, ou null quando a conexão daqui fica como está. */
  private async prepareConnection(
    input: Content['connections'][number],
    target: (projectId: string | null) => string,
    replace: boolean
  ): Promise<(() => void) | null> {
    const { id, projectId, ...rest } = input
    const fromFile = 'password' in rest ? rest.password : undefined
    const fields = { ...rest } as ConnectionFields & { password?: string }
    delete fields.password
    const current = this.connections.find(id)
    if (current && !replace) return null
    const keep =
      fromFile === undefined && current && addressOf(current) === addressOf(fields)
        ? await this.passwordOf(current)
        : undefined
    const password = usesPassword(fields) ? (fromFile ?? keep ?? null) : null
    const sealed = password === null ? null : await this.seal(password)
    const scope = projectId === null ? null : target(projectId)
    return () => this.connections.write(id, scope, fields, password, sealed)
  }

  private async prepareHttp(
    scope: string,
    { http }: Scope,
    replace: boolean
  ): Promise<(() => void) | null> {
    if (!http) return null
    const current = await this.http.read(scope)
    const collection = {
      requests: mergeBy(current.requests, http.requests, byId, replace),
      variables: mergeBy(current.variables, http.variables, byName, replace)
    }
    const sealed = await this.seal(JSON.stringify(collection))
    return () => this.http.write(scope, collection, sealed)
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
  private async passwordOf(connection: Connection): Promise<string | undefined> {
    try {
      return await this.connections.password(connection.id)
    } catch {
      return undefined
    }
  }

  private async httpOf(scope: string): Promise<Scope['http'] | null> {
    try {
      const { requests, variables } = await this.http.read(scope)
      return requests.length + variables.length > 0 ? { requests, variables } : null
    } catch {
      return null
    }
  }
}
