import { parse } from 'yaml'
import type { ComposeService, ServiceState } from '../../../../shared/types'

export const COMPOSE_FILES = [
  'compose.yaml',
  'compose.yml',
  'docker-compose.yaml',
  'docker-compose.yml'
]

const DATABASE_IMAGES: [RegExp, string][] = [
  [/postgis|postgres|timescale/, 'PostgreSQL'],
  [/mariadb/, 'MariaDB'],
  [/mysql/, 'MySQL'],
  [/mongo/, 'MongoDB'],
  [/mssql|sqlserver/, 'SQL Server']
]

const VARIABLE = /\$\$|\$\{(\w+)(?:(:?[-?+])([^}]*))?\}|\$([A-Za-z_]\w*)/g

function interpolate(value: string, unknown: (name: string) => string): string {
  return value.replace(VARIABLE, (match, braced, operator, argument, plain) => {
    if (match === '$$') return '$'
    return operator?.endsWith('-') ? argument : unknown(braced ?? plain)
  })
}

/** Troca ${VAR:-padrão} pelo padrão e ${VAR} pelo próprio nome. Serve só para mostrar na tela. */
export const applyDefaults = (value: string): string => interpolate(value, (name) => name)

/** Igual, mas devolve null quando o valor depende de uma variável que o arquivo não informa. */
export function knownValue(value: string): string | null {
  let known = true
  const result = interpolate(value, () => {
    known = false
    return ''
  })
  return known ? result : null
}

function publishedPort(port: unknown): string | null {
  if (typeof port === 'object' && port !== null && 'published' in port) {
    return applyDefaults(String(port.published))
  }
  const parts = applyDefaults(String(port)).split(':')
  // "5432" sozinho não publica uma porta fixa no computador
  return parts.length > 1 ? parts[parts.length - 2] : null
}

export function parseCompose(source: string): ComposeService[] {
  const document = parse(source) as { services?: Record<string, unknown> } | null
  return Object.entries(document?.services ?? {}).map(([name, raw]) => {
    const service = (raw ?? {}) as { image?: unknown; ports?: unknown }
    const ports = Array.isArray(service.ports) ? service.ports : []
    return {
      name,
      image: service.image ? applyDefaults(String(service.image)) : null,
      ports: ports.map(publishedPort).filter((port) => port !== null),
      state: 'unknown'
    }
  })
}

export function serviceStates(
  entries: { Service: string; State: string }[]
): Map<string, ServiceState> {
  const states = new Map<string, ServiceState>()
  for (const { Service, State } of entries) {
    if (states.get(Service) !== 'running') {
      states.set(Service, State === 'running' ? 'running' : 'stopped')
    }
  }
  return states
}

/** Nome do banco pela imagem, ou null se a imagem não for de um banco. */
export function databaseName(image: string): string | null {
  const name = image.toLowerCase()
  // Ferramentas de administração e exporters têm o nome do banco, mas não são o banco
  if (/express|admin|exporter|backup/.test(name)) return null
  return DATABASE_IMAGES.find(([pattern]) => pattern.test(name))?.[1] ?? null
}

export function findDatabase(
  services: ComposeService[]
): { label: string; port: string | null; state: ServiceState } | null {
  for (const service of services) {
    if (!service.image) continue
    const name = databaseName(service.image)
    if (!name) continue
    const tag = service.image.slice(service.image.lastIndexOf('/') + 1)
    const version = /:v?(\d+(?:\.\d+)*)/.exec(tag)?.[1]
    return {
      label: version ? `${name} ${version}` : name,
      port: service.ports[0] ?? null,
      state: service.state
    }
  }
  return null
}
