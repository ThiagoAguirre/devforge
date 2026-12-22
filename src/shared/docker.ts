import type { ComposeService } from './types'

export type ContainerAction = 'start' | 'stop' | 'restart' | 'pause' | 'unpause' | 'rm'

export interface Container {
  id: string
  name: string
  image: string
  group?: string
  state?: string
  running: boolean
  /** Texto do Docker, como "Up 2 hours" */
  status: string
  ports: string
  /** Faz parte do Docker Compose deste projeto */
  inProject: boolean
}

/** Um ambiente inteiro do Docker Compose */
export interface ComposeStack {
  name: string
  /** É o arquivo da pasta do projeto aberto */
  own: boolean
  detail: string
  services: ComposeService[]
  problem: string | null
}

/** `up` e `build` leem o arquivo, então só valem para o ambiente do projeto aberto */
export type ComposeAction = 'up' | 'build' | 'pull' | 'start' | 'stop' | 'restart' | 'down'

export interface DockerInventory {
  images: { id: string; name: string; size: string; created: string }[]
  volumes: { name: string; driver: string }[]
}

export interface DockerNetwork {
  id: string
  name: string
  driver: string
  subnet: string | null
  internal: boolean
  containers: { name: string; ip: string; ports: string; inProject: boolean }[]
}

export interface Usage {
  name: string
  cpu: number
  memory: string
  bytes: number
  net: string
}
export const reports = {
  builds: ['buildx', 'history', 'ls'],
  builders: ['buildx', 'ls'],
  models: ['model', 'list'],
  loaded: ['model', 'ps'],
  profiles: ['mcp', 'profile', 'list'],
  catalogs: ['mcp', 'catalog', 'list'],
  disk: ['system', 'df'],
  pods: ['get', 'pods', '-A', '-o', 'wide'],
  services: ['get', 'services', '-A', '-o', 'wide'],
  deployments: ['get', 'deployments', '-A', '-o', 'wide']
} as const
export type Report = keyof typeof reports
export type Operation =
  | {
      type:
        | 'pull'
        | 'volume'
        | 'network'
        | 'build'
        | 'model'
        | 'removeImage'
        | 'removeVolume'
        | 'removeNetwork'
      value: string
    }
  | { type: 'run'; value: string; name?: string; host?: number; port?: number }
