import type { RedisEndpoint, RedisProfile, KeyPage, KeyInfo } from './redis'
import type { BackupSummary, ChosenBackup } from './app-backup'
import type { AiAnswer, AiQuestion } from './ai'
import type { ArchitectureGraph } from './architecture'
import type {
  AwsLogLine,
  AwsMetric,
  AwsMetricTarget,
  AwsOverview,
  AwsSettings,
  CostReport
} from './aws'
import type { Connection, ConnectionInput } from './connections'
import type { Diagram } from './diagram'
import type { EnvironmentFolder } from './environments'
import type {
  FileChange,
  FileContent,
  FileDraft,
  FileEntry,
  FileVersion,
  SearchResult,
  TextFile,
  TextSearch
} from './files'
import type {
  ConnectionSuggestion,
  FavoriteQuery,
  QueryResult,
  RowChange,
  SchemaTable
} from './database'
import type {
  ComposeAction,
  ComposeStack,
  Report,
  Usage,
  Operation,
  Container,
  ContainerAction,
  DockerInventory,
  DockerNetwork
} from './docker'
import type {
  ForgeAccount,
  ForgeOverview,
  ForgeProvider,
  ForgePullDetails,
  ForgeRepository,
  NewForgePull
} from './forge'
import type {
  GitBranch,
  GitCommit,
  GitCommitDetails,
  GitFileAction,
  GitStatus,
  GitSync
} from './git'
import type {
  HttpCollection,
  HttpPair,
  HttpRequest,
  HttpResponse,
  SavedHttpCollection
} from './http'
import type {
  KafkaMessage,
  KafkaOverview,
  KafkaSource,
  NewKafkaMessage,
  NewKafkaTopic
} from './kafka'
import type {
  Project,
  ProjectOverview,
  Result,
  TerminalDataEvent,
  TerminalSnapshot,
  TerminalTarget
} from './types'

/**
 * Tudo que a tela pode pedir ao processo principal. Para acrescentar uma função:
 * declare aqui, inclua o nome em METHODS e o TypeScript aponta onde falta implementar.
 */
export interface Api {
  projects: {
    list(): Project[]
    /** Escolhe a pasta e cria o projeto, ou abre o que já existe nela; null se cancelar */
    openFolder(): Project | null
    overview(projectId: string): ProjectOverview
    /** Tira da lista; não apaga arquivos */
    forget(projectId: string): null
    reveal(projectId: string): null
    /** Aponta o projeto para outra pasta; null se cancelar */
    changeFolder(projectId: string): Project | null
  }
  terminal: {
    /** Continua o terminal já aberto, ou começa outro. Fora de um projeto, só em containers */
    open(projectId: string | null, target: TerminalTarget, restart?: boolean): TerminalSnapshot
  }
  connections: {
    /** Todas, com e sem projeto */
    list(): Connection[]
    save(input: ConnectionInput): Connection
    remove(connectionId: string): null
    /** Conecta e descreve o que encontrou */
    test(input: ConnectionInput): string
  }
  database: {
    /** Conexão deduzida do Docker Compose, para preencher o formulário */
    suggest(projectId: string): ConnectionSuggestion | null
    schema(connectionId: string): SchemaTable[]
    run(connectionId: string, text: string, requestId: string): QueryResult
    /** Salva as alterações feitas na tabela, todas ou nenhuma */
    applyChanges(
      connectionId: string,
      table: { schema: string; name: string },
      changes: RowChange[]
    ): null
    favorites(connectionId: string): FavoriteQuery[]
    saveFavorites(connectionId: string, favorites: FavoriteQuery[]): null
    /** Pergunta onde salvar; devolve o arquivo, ou null se a pessoa cancelar */
    backup(connectionId: string, requestId: string): string | null
    /** Pergunta qual arquivo e troca o conteúdo do banco pelo dele */
    restore(connectionId: string, requestId: string): string | null
  }
  redis: {
    profiles(projectId: string | null): RedisProfile[]
    saveProfiles(projectId: string | null, profiles: RedisProfile[]): null
    scan(endpoint: RedisEndpoint, pattern: string, cursor: string): KeyPage
    inspect(endpoint: RedisEndpoint, key: string): KeyInfo
  }
  docker: {
    usage(): Usage[]
    report(key: Report): string
    execute(input: Operation): string
    containers(projectId: string | null): Container[]
    logs(containerId: string): string
    act(containerId: string, action: ContainerAction): null
    inventory(): DockerInventory
    /** O do projeto primeiro, mesmo parado, e os outros que o Docker conhece */
    stacks(projectId: string | null): ComposeStack[]
    /** `stack` null é o ambiente do projeto. Volumes nunca são apagados */
    compose(projectId: string | null, stack: string | null, action: ComposeAction): null
    networks(projectId: string | null): DockerNetwork[]
  }
  architecture: {
    detected(projectId: string): ArchitectureGraph
    /** Do último alterado para o mais antigo. null são os da tela inicial */
    diagrams(projectId: string | null): Diagram[]
    /** Cria ou substitui */
    saveDiagram(projectId: string | null, diagram: Diagram): null
    removeDiagram(projectId: string | null, diagramId: string): null
    /** Pergunta a pasta e salva os arquivos; devolve a pasta, ou null se a pessoa cancelar */
    saveCode(files: TextFile[]): string | null
  }
  files: {
    /** Conteúdo de cada pasta pedida; '' é a raiz. As que não existem mais ficam de fora */
    list(projectId: string, folders: string[]): Record<string, FileEntry[]>
    /** O que mudou desde o último commit, por caminho */
    changes(projectId: string): Record<string, FileChange>
    read(projectId: string, path: string): FileContent
    /** null quando o arquivo não existe mais */
    versions(projectId: string, paths: string[]): Record<string, FileVersion | null>
    /** Devolve a versão nova, ou null sem gravar se outro programa mudou o arquivo antes */
    save(projectId: string, path: string, draft: FileDraft): FileVersion | null
    create(projectId: string, path: string, folder: boolean): null
    move(projectId: string, from: string, to: string): null
    /** Manda para a lixeira do sistema */
    remove(projectId: string, path: string): null
    /** Todos os arquivos, sem os que o .gitignore esconde */
    all(projectId: string): string[]
    search(projectId: string, search: TextSearch, requestId: string): SearchResult
  }
  environments: {
    /** Só os nomes das variáveis e se têm valor. Os valores nunca chegam à tela */
    read(projectId: string): EnvironmentFolder[]
    /** Acrescenta ao arquivo, sem valor, os nomes que só os outros da pasta têm */
    addMissing(projectId: string, folder: string, file: string): null
  }
  git: {
    /** null quando a pasta não é um repositório */
    status(projectId: string): GitStatus | null
    init(projectId: string): null
    diff(projectId: string, path: string, staged: boolean): string
    /** `discard` perde as alterações: volta ao que está preparado e apaga arquivos novos */
    files(projectId: string, action: GitFileAction, paths: string[]): null
    commit(projectId: string, message: string): null
    branches(projectId: string): GitBranch[]
    switchBranch(projectId: string, name: string): null
    createBranch(projectId: string, name: string): null
    removeBranch(projectId: string, name: string): null
    log(projectId: string): GitCommit[]
    show(projectId: string, hash: string): GitCommitDetails
    /** Usa o login do Git que já existe no computador */
    sync(projectId: string, action: GitSync, requestId: string): null
    addRemote(projectId: string, url: string): null
    /** Pergunta a pasta, baixa o repositório e cria o projeto; null se a pessoa cancelar */
    clone(url: string, requestId: string): Project | null
  }
  forge: {
    accounts(): ForgeAccount[]
    /** Confere o token com o servidor antes de guardar */
    connect(host: string, provider: ForgeProvider, token: string): ForgeAccount
    disconnect(host: string): null
    /** null quando o projeto não tem um servidor */
    repository(projectId: string): ForgeRepository | null
    overview(projectId: string): ForgeOverview
    pull(projectId: string, number: number): ForgePullDetails
    /** Devolve o endereço do que foi criado */
    create(projectId: string, input: NewForgePull): string
  }
  checklists: {
    done(projectId: string | null): string[]
    save(projectId: string | null, done: string[]): null
  }
  kafka: {
    /** O último usado no projeto, ou o endereço deduzido do Docker Compose */
    source(projectId: string): KafkaSource
    /** Lê tópicos e grupos. Com projeto, lembra a origem para a próxima vez */
    connect(source: KafkaSource, projectId: string | null): KafkaOverview
    createTopic(source: KafkaSource, topic: NewKafkaTopic): null
    produce(source: KafkaSource, message: NewKafkaMessage): null
    /** Últimas mensagens de um tópico, sem alterar grupos existentes */
    messages(source: KafkaSource, topic: string): KafkaMessage[]
    /** Acrescenta um broker ao arquivo do Docker Compose; devolve o nome do arquivo */
    addToCompose(projectId: string): string
  }
  aws: {
    profiles(): string[]
    settings(projectId: string): AwsSettings
    /** Com projeto, lembra perfil e região para a próxima vez */
    overview(settings: AwsSettings, projectId: string | null): AwsOverview
    metric(settings: AwsSettings, target: AwsMetricTarget): AwsMetric
    /** Última hora de um grupo do CloudWatch, da linha mais nova para a mais antiga */
    logs(settings: AwsSettings, group: string, filter: string): AwsLogLine[]
    /** Cada chamada custa US$ 0,01 na conta da pessoa */
    costs(settings: AwsSettings): CostReport
  }
  http: {
    collection(projectId: string | null): SavedHttpCollection
    /** Guarda cifrado: endereços, cabeçalhos e corpos costumam ter senhas e tokens */
    save(projectId: string | null, collection: HttpCollection): null
    send(request: HttpRequest, variables: HttpPair[], requestId: string): HttpResponse
  }
  ai: {
    ask(question: AiQuestion, requestId: string): AiAnswer
  }
  appBackup: {
    /** Pergunta onde salvar. Sem senha, o arquivo não leva senhas nem requisições HTTP */
    save(password: string | null): string | null
    /** Pergunta qual arquivo importar */
    choose(): ChosenBackup | null
    /** O que há no arquivo escolhido, sem importar nada */
    preview(password: string | null): BackupSummary
    /** Junta com o que existe aqui; `replace` troca o que está nos dois lados */
    restore(replace: boolean): null
  }
  requests: {
    cancel(requestId: string): null
  }
}

type Names<T> = readonly (keyof T)[]

export const METHODS = {
  projects: ['list', 'openFolder', 'overview', 'forget', 'reveal', 'changeFolder'],
  terminal: ['open'],
  connections: ['list', 'save', 'remove', 'test'],
  database: [
    'suggest',
    'schema',
    'run',
    'applyChanges',
    'favorites',
    'saveFavorites',
    'backup',
    'restore'
  ],
  redis: ['profiles', 'saveProfiles', 'scan', 'inspect'],
  docker: [
    'usage',
    'report',
    'execute',
    'containers',
    'logs',
    'act',
    'inventory',
    'stacks',
    'compose',
    'networks'
  ],
  architecture: ['detected', 'diagrams', 'saveDiagram', 'removeDiagram', 'saveCode'],
  files: [
    'list',
    'changes',
    'read',
    'versions',
    'save',
    'create',
    'move',
    'remove',
    'all',
    'search'
  ],
  environments: ['read', 'addMissing'],
  git: [
    'status',
    'init',
    'diff',
    'files',
    'commit',
    'branches',
    'switchBranch',
    'createBranch',
    'removeBranch',
    'log',
    'show',
    'sync',
    'addRemote',
    'clone'
  ],
  forge: ['accounts', 'connect', 'disconnect', 'repository', 'overview', 'pull', 'create'],
  checklists: ['done', 'save'],
  kafka: ['source', 'connect', 'createTopic', 'produce', 'messages', 'addToCompose'],
  aws: ['profiles', 'settings', 'overview', 'metric', 'logs', 'costs'],
  http: ['collection', 'save', 'send'],
  ai: ['ask'],
  appBackup: ['save', 'choose', 'preview', 'restore'],
  requests: ['cancel']
} as const satisfies { [G in keyof Api]: Names<Api[G]> }

export const channel = (group: string, method: string): string => `${group}:${method}`

export const TERMINAL_CHANNELS = {
  write: 'terminal:write',
  resize: 'terminal:resize',
  data: 'terminal:data'
} as const

/** A mesma Api vista pela tela: tudo assíncrono e com erro como valor. */
type Remote<T> = {
  [M in keyof T]: T[M] extends (...args: infer A) => infer R
    ? (...args: A) => Promise<Result<R>>
    : never
}

export type DevForgeApi = { [G in keyof Api]: Remote<Api[G]> } & {
  terminal: {
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    onData(listener: (event: TerminalDataEvent) => void): () => void
  }
}

/** A mesma Api vista por quem implementa: argumentos chegam sem validação. */
export type Handlers = {
  [G in keyof Api]: {
    [M in keyof Api[G]]: Api[G][M] extends (...args: never[]) => infer R
      ? (...args: unknown[]) => R | Promise<R>
      : never
  }
}
