export type ContainerAction = 'start' | 'stop' | 'restart'

export interface Container {
  id: string
  name: string
  image: string
  running: boolean
  /** Texto do Docker, como "Up 2 hours" */
  status: string
  ports: string
  /** Faz parte do Docker Compose deste projeto */
  inProject: boolean
}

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
