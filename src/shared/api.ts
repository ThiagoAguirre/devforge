import type { RedisEndpoint, RedisProfile, KeyPage, KeyInfo } from './redis'
import type { AiAnswer, AiQuestion } from './ai'
import type { ArchitectureGraph } from './architecture'
import type { AwsMetric, AwsMetricTarget, AwsOverview, AwsSettings, CostReport } from './aws'
import type { Connection, ConnectionInput } from './connections'
import type { Diagram } from './diagram'
import type { ConnectionSuggestion, QueryResult, SchemaTable } from './database'
import type {
  Report,
  Usage,
  Operation,
  Container,
  ContainerAction,
  DockerInventory,
  DockerNetwork
} from './docker'
import type { KafkaMessage, KafkaOverview, NewKafkaMessage, NewKafkaTopic } from './kafka'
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
    /** Continua o terminal já aberto, ou começa outro */
    open(projectId: string, target: TerminalTarget, restart?: boolean): TerminalSnapshot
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
    networks(projectId: string | null): DockerNetwork[]
  }
  architecture: {
    detected(projectId: string): ArchitectureGraph
    /** Do último alterado para o mais antigo. null são os da tela inicial */
    diagrams(projectId: string | null): Diagram[]
    /** Cria ou substitui */
    saveDiagram(projectId: string | null, diagram: Diagram): null
    removeDiagram(projectId: string | null, diagramId: string): null
  }
  checklists: {
    done(projectId: string | null): string[]
    save(projectId: string | null, done: string[]): null
  }
  kafka: {
    /** Endereço salvo ou deduzido do Docker Compose */
    brokers(projectId: string): string
    /** Lê tópicos e grupos. Com projeto, lembra o endereço para a próxima vez */
    connect(brokers: string, projectId: string | null): KafkaOverview
    createTopic(brokers: string, topic: NewKafkaTopic): null
    produce(brokers: string, message: NewKafkaMessage): null
    /** Últimas mensagens de um tópico, sem alterar grupos existentes */
    messages(brokers: string, topic: string): KafkaMessage[]
    /** Acrescenta um broker ao arquivo do Docker Compose; devolve o nome do arquivo */
    addToCompose(projectId: string): string
  }
  aws: {
    profiles(): string[]
    settings(projectId: string): AwsSettings
    /** Com projeto, lembra perfil e região para a próxima vez */
    overview(settings: AwsSettings, projectId: string | null): AwsOverview
    metric(settings: AwsSettings, target: AwsMetricTarget): AwsMetric
    /** Cada chamada custa US$ 0,01 na conta da pessoa */
    costs(settings: AwsSettings): CostReport
  }
  ai: {
    ask(question: AiQuestion, requestId: string): AiAnswer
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
  database: ['suggest', 'schema', 'run'],
  redis: ['profiles', 'saveProfiles', 'scan', 'inspect'],
  docker: ['usage', 'report', 'execute', 'containers', 'logs', 'act', 'inventory', 'networks'],
  architecture: ['detected', 'diagrams', 'saveDiagram', 'removeDiagram'],
  checklists: ['done', 'save'],
  kafka: ['brokers', 'connect', 'createTopic', 'produce', 'messages', 'addToCompose'],
  aws: ['profiles', 'settings', 'overview', 'metric', 'costs'],
  ai: ['ask'],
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
