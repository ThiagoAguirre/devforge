import { parse } from 'yaml'
import { DEFAULT_PORTS, type ConnectionSuggestion } from '../../../../shared/database'
import type { DatabaseId } from '../../../../shared/types'
import { databaseName, knownValue, parseCompose } from '../../docker/domain/compose'

const KINDS: Record<string, DatabaseId> = {
  PostgreSQL: 'postgres',
  MySQL: 'mysql',
  MariaDB: 'mysql',
  MongoDB: 'mongo'
}

/** null marca um valor que vem de uma variável de ambiente e não está no arquivo. */
function environmentOf(service: unknown): Record<string, string | null | undefined> {
  const raw = (service as { environment?: unknown })?.environment
  const pairs: [string, unknown][] = Array.isArray(raw)
    ? raw.map((line) => {
        const [key, ...value] = String(line).split('=')
        return [key, value.join('=')]
      })
    : Object.entries(raw ?? {})
  return Object.fromEntries(pairs.map(([key, value]) => [key, knownValue(String(value ?? ''))]))
}

/** Deduz a conexão do primeiro banco do Docker Compose que publica uma porta. */
export function suggestConnection(source: string): ConnectionSuggestion | null {
  const raw = (parse(source) as { services?: Record<string, unknown> } | null)?.services ?? {}
  for (const service of parseCompose(source)) {
    const kind = KINDS[(service.image && databaseName(service.image)) || '']
    if (!kind || service.ports.length === 0) continue
    const env = environmentOf(raw[service.name])
    /** Primeira variável presente. null continua null: existe, mas não sabemos o valor. */
    const read = (names: string[], fallback: string | null = ''): string | null => {
      const name = names.find((item) => env[item] !== undefined && env[item] !== '')
      return name ? env[name]! : fallback
    }
    const [user, password, database] = {
      postgres: () => {
        const user = read(['POSTGRES_USER'], 'postgres')
        return [user, read(['POSTGRES_PASSWORD']), read(['POSTGRES_DB'], user)]
      },
      mysql: () => {
        const user = read(['MYSQL_USER', 'MARIADB_USER'])
        return [
          user === '' ? 'root' : user,
          read(
            user === ''
              ? ['MYSQL_ROOT_PASSWORD', 'MARIADB_ROOT_PASSWORD']
              : ['MYSQL_PASSWORD', 'MARIADB_PASSWORD']
          ),
          read(['MYSQL_DATABASE', 'MARIADB_DATABASE'])
        ]
      },
      mongo: () => [
        read(['MONGO_INITDB_ROOT_USERNAME']),
        read(['MONGO_INITDB_ROOT_PASSWORD']),
        read(['MONGO_INITDB_DATABASE'], 'app')
      ]
    }[kind]()
    return {
      name: `${service.name} (dev)`,
      kind,
      host: 'localhost',
      port: Number(service.ports[0]) || DEFAULT_PORTS[kind],
      user: user ?? '',
      password: password ?? '',
      database: database ?? '',
      ssl: 'off',
      readOnly: false,
      missing: Object.entries({ user, password, database })
        .filter(([, value]) => value === null)
        .map(([field]) => field as 'user' | 'password' | 'database')
    }
  }
  return null
}
