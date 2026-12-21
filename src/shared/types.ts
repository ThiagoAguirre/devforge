export type StackId = 'node' | 'laravel' | 'spring' | 'fastapi' | 'react' | 'next'
export type DatabaseId = 'postgres' | 'mysql' | 'mongo'
export type AgentId = 'claude' | 'codex'

export const STACKS: { id: StackId; label: string }[] = [
  { id: 'node', label: 'Node.js' },
  { id: 'laravel', label: 'Laravel' },
  { id: 'spring', label: 'Spring Boot' },
  { id: 'fastapi', label: 'FastAPI' },
  { id: 'react', label: 'React' },
  { id: 'next', label: 'Next.js' }
]

export const DATABASES: { id: DatabaseId; label: string }[] = [
  { id: 'postgres', label: 'PostgreSQL' },
  { id: 'mysql', label: 'MySQL' },
  { id: 'mongo', label: 'MongoDB' }
]

export const AGENTS: { id: AgentId; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' }
]

export interface Project {
  id: string
  name: string
  path: string
  description: string
  agent: AgentId | null
  createdAt: string
  lastOpenedAt: string
}

export interface NewProjectInput {
  name: string
  parentPath: string
  description: string
  stack: StackId
  database: DatabaseId
  agent: AgentId
}

export type ServiceState = 'running' | 'stopped' | 'unknown'

export interface ComposeService {
  name: string
  image: string | null
  ports: string[]
  state: ServiceState
}

export interface ProjectOverview {
  project: Project
  folderExists: boolean
  stacks: string[]
  database: { label: string; port: string | null; state: ServiceState } | null
  docker: {
    /** null quando o projeto não tem arquivo compose */
    composeFile: string | null
    services: ComposeService[]
    /** Motivo pelo qual não deu para ler o estado dos containers */
    problem: string | null
  }
  architecture: { label: string; detail: string } | null
  environments: { name: string; file: string }[]
}

/** 'build' abre o agente já com a tarefa de construir o que está no DEVFORGE.md */
export type TerminalKind = 'shell' | 'agent' | 'build' | 'compose'

export interface TerminalSnapshot {
  id: string
  /** Saída acumulada até agora */
  buffer: string
  /** Total de caracteres já emitidos; descarta eventos que já estão no buffer */
  offset: number
}

export interface TerminalDataEvent {
  id: string
  data: string
  offset: number
}

/** Erros esperados voltam como valor, para a tela mostrar a mensagem certa. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string }
