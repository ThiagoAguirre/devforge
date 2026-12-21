import { parse } from 'yaml'
import { DEFAULT_PORTS, type ConnectionSuggestion } from '../../../../shared/database'
import type { DatabaseId } from '../../../../shared/types'
import { applyDefaults, databaseName, parseCompose } from '../../docker/domain/compose'

const KINDS: Record<string, DatabaseId> = {
  PostgreSQL: 'postgres',
  MySQL: 'mysql',
  MariaDB: 'mysql',
  MongoDB: 'mongo'
}

function environmentOf(service: unknown): Record<string, string> {
  const raw = (service as { environment?: unknown })?.environment
  const pairs: [string, unknown][] = Array.isArray(raw)
    ? raw.map((line) => {
        const [key, ...value] = String(line).split('=')
        return [key, value.join('=')]
      })
    : Object.entries(raw ?? {})
  return Object.fromEntries(pairs.map(([key, value]) => [key, applyDefaults(String(value ?? ''))]))
}

/** Deduz a conexão do primeiro banco do Docker Compose que publica uma porta. */
export function suggestConnection(source: string): ConnectionSuggestion | null {
  const raw = (parse(source) as { services?: Record<string, unknown> } | null)?.services ?? {}
  for (const service of parseCompose(source)) {
    const kind = KINDS[(service.image && databaseName(service.image)) || '']
    if (!kind || service.ports.length === 0) continue
    const env = environmentOf(raw[service.name])
    const credentials = {
      postgres: () => {
        const user = env.POSTGRES_USER || 'postgres'
        return [user, env.POSTGRES_PASSWORD, env.POSTGRES_DB || user]
      },
      mysql: () => {
        const user = env.MYSQL_USER || env.MARIADB_USER
        return [
          user || 'root',
          user
            ? env.MYSQL_PASSWORD || env.MARIADB_PASSWORD
            : env.MYSQL_ROOT_PASSWORD || env.MARIADB_ROOT_PASSWORD,
          env.MYSQL_DATABASE || env.MARIADB_DATABASE
        ]
      },
      mongo: () => [
        env.MONGO_INITDB_ROOT_USERNAME,
        env.MONGO_INITDB_ROOT_PASSWORD,
        env.MONGO_INITDB_DATABASE || 'app'
      ]
    }[kind]()
    const [user = '', password = '', database = ''] = credentials
    return {
      name: `${service.name} (dev)`,
      kind,
      host: 'localhost',
      port: Number(service.ports[0]) || DEFAULT_PORTS[kind],
      user,
      password,
      database,
      ssl: 'off',
      readOnly: false
    }
  }
  return null
}
