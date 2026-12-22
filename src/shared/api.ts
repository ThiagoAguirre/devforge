import type { RedisEndpoint, RedisProfile, KeyPage, KeyInfo } from './redis'
import type { AiAnswer, AiQuestion } from './ai'
import type { ArchitectureGraph } from './architecture'
import type { AwsMetric, AwsMetricTarget, AwsOverview, AwsSettings, CostReport } from './aws'
import type {
  Connection,
  ConnectionInput,
  ConnectionSuggestion,
  QueryResult,
  SchemaTable
} from './database'
import type {
  Usage,
  Report,
  Operation,
  Container,
  ContainerAction,
  DockerInventory,
  DockerNetwork
} from './docker'
import type { KafkaMessage, KafkaOverview, NewKafkaMessage, NewKafkaTopic } from './kafka'
import type {
  AgentId,
  NewProjectInput,
  Project,
  ProjectOverview,
  Result,
  TerminalDataEvent,
  TerminalKind,
  TerminalSnapshot
} from './types'

/**
 * Tudo que a tela pode pedir ao processo principal. Para acrescentar uma função:
 * declare aqui, inclua o nome em METHODS e o TypeScript aponta onde falta implementar.
 */
export interface Api {
  projects: {
    list(): Project[]
    create(input: NewProjectInput): Project
    /** Abre o seletor de pasta; null se a pessoa cancelar */
    openFolder(): Project | null
    overview(projectId: string): ProjectOverview
    /** Tira da lista; não apaga arquivos */
    forget(projectId: string): null
    reveal(projectId: string): null
    pickParent(): string | null
    defaultParent(): string
  }
  terminal: {
    open(
      projectId: string,
      kind: TerminalKind,
      agent?: AgentId,
      restart?: boolean
    ): TerminalSnapshot
  }
  database: {
    all(): Connection[]
    list(projectId: string): Connection[]
    /** Conexão deduzida do Docker Compose, para preencher o formulário */
    suggest(projectId: string): ConnectionSuggestion | null
    save(input: ConnectionInput): Connection
    remove(connectionId: string): null
    /** Conecta e devolve a versão do servidor */
    test(input: ConnectionInput): string
    schema(connectionId: string): SchemaTable[]
    run(connectionId: string, text: string, requestId: string): QueryResult
  }
  redis: {
    profiles(projectId: string): RedisProfile[]
    saveProfiles(projectId: string, profiles: RedisProfile[]): null
    scan(endpoint: RedisEndpoint, pattern: string, cursor: string): KeyPage
    inspect(endpoint: RedisEndpoint, key: string): KeyInfo
  }
  docker: {
    usage(): Usage[]
    report(key: Report): string
    execute(input: Operation): string
    containers(projectId: string): Container[]
    logs(containerId: string): string
    act(containerId: string, action: ContainerAction): null
    inventory(): DockerInventory
    networks(projectId: string): DockerNetwork[]
  }
  architecture: {
    detected(projectId: string): ArchitectureGraph
    draft(projectId: string): ArchitectureGraph
    saveDraft(projectId: string, graph: ArchitectureGraph): null
  }
  checklists: {
    done(projectId: string): string[]
    save(projectId: string, done: string[]): null
  }
  kafka: {
    /** Endereço salvo ou deduzido do Docker Compose */
    brokers(projectId: string): string
    /** Salva o endereço e lê tópicos e grupos */
    connect(projectId: string, brokers: string): KafkaOverview
    createTopic(projectId: string, topic: NewKafkaTopic): null
    produce(projectId: string, message: NewKafkaMessage): null
    /** Últimas mensagens de um tópico, sem alterar grupos existentes */
    messages(projectId: string, topic: string): KafkaMessage[]
    /** Acrescenta um broker ao arquivo do Docker Compose; devolve o nome do arquivo */
    addToCompose(projectId: string): string
  }
  aws: {
    profiles(): string[]
    settings(projectId: string): AwsSettings
    overview(projectId: string, settings: AwsSettings): AwsOverview
    metric(projectId: string, target: AwsMetricTarget): AwsMetric
    /** Cada chamada custa US$ 0,01 na conta da pessoa */
    costs(projectId: string): CostReport
  }
  ai: {
    installed(): Record<AgentId, boolean>
    ask(question: AiQuestion, requestId: string): AiAnswer
  }
  requests: {
    cancel(requestId: string): null
  }
}

type Names<T> = readonly (keyof T)[]

export const METHODS = {
  projects: [
    'list',
    'create',
    'openFolder',
    'overview',
    'forget',
    'reveal',
    'pickParent',
    'defaultParent'
  ],
  terminal: ['open'],
  database: ['all', 'list', 'suggest', 'save', 'remove', 'test', 'schema', 'run'],
  redis: ['profiles', 'saveProfiles', 'scan', 'inspect'],
  docker: ['usage', 'report', 'execute', 'containers', 'logs', 'act', 'inventory', 'networks'],
  architecture: ['detected', 'draft', 'saveDraft'],
  checklists: ['done', 'save'],
  kafka: ['brokers', 'connect', 'createTopic', 'produce', 'messages', 'addToCompose'],
  aws: ['profiles', 'settings', 'overview', 'metric', 'costs'],
  ai: ['installed', 'ask'],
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
