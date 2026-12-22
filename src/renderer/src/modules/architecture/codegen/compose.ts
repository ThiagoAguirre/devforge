import { stringify } from 'yaml'
import type { Drawing } from '../../../../../shared/diagram'
import { envName, listNames, partsOf, type Generated, type Part } from './parts'

/** Bancos e filas que têm uma imagem pronta para desenvolvimento. */
interface Ready {
  image: string
  port: number
  environment?: Record<string, string>
  command?: string[]
  volume?: string
  health: string
  /** Endereço que os outros serviços usam */
  url: (name: string) => string
}

/** Sem valor, o Compose para e diz o que falta, em vez de subir com uma senha fraca. */
const secret = (name: string): string => `\${${name}:?defina no arquivo .env}`

const POSTGRES: Ready = {
  image: 'postgres:17-alpine',
  port: 5432,
  environment: {
    POSTGRES_USER: 'app',
    POSTGRES_DB: 'app',
    POSTGRES_PASSWORD: secret('POSTGRES_PASSWORD')
  },
  volume: '/var/lib/postgresql/data',
  health: 'pg_isready -U app',
  url: (name) => `postgres://app:${secret('POSTGRES_PASSWORD')}@${name}:5432/app`
}

const READY = {
  postgres: POSTGRES,
  mysql: {
    image: 'mysql:8.4',
    port: 3306,
    environment: {
      MYSQL_USER: 'app',
      MYSQL_DATABASE: 'app',
      MYSQL_PASSWORD: secret('MYSQL_PASSWORD'),
      MYSQL_RANDOM_ROOT_PASSWORD: 'yes'
    },
    volume: '/var/lib/mysql',
    health: 'mysqladmin ping -h 127.0.0.1 --silent',
    url: (name) => `mysql://app:${secret('MYSQL_PASSWORD')}@${name}:3306/app`
  },
  mongo: {
    image: 'mongo:8',
    port: 27017,
    environment: {
      MONGO_INITDB_ROOT_USERNAME: 'app',
      MONGO_INITDB_ROOT_PASSWORD: secret('MONGO_PASSWORD')
    },
    volume: '/data/db',
    health: "mongosh --quiet --eval 'db.adminCommand({ ping: 1 })'",
    url: (name) => `mongodb://app:${secret('MONGO_PASSWORD')}@${name}:27017/?authSource=admin`
  },
  redis: {
    image: 'redis:8-alpine',
    port: 6379,
    health: 'redis-cli ping',
    url: (name) => `redis://${name}:6379`
  },
  rabbitmq: {
    image: 'rabbitmq:4-management-alpine',
    port: 5672,
    environment: {
      RABBITMQ_DEFAULT_USER: 'app',
      RABBITMQ_DEFAULT_PASS: secret('RABBITMQ_PASSWORD')
    },
    volume: '/var/lib/rabbitmq',
    health: 'rabbitmq-diagnostics -q ping',
    url: (name) => `amqp://app:${secret('RABBITMQ_PASSWORD')}@${name}:5672`
  },
  opensearch: {
    image: 'opensearchproject/opensearch:3',
    port: 9200,
    environment: { 'discovery.type': 'single-node', DISABLE_SECURITY_PLUGIN: 'true' },
    volume: '/usr/share/opensearch/data',
    health: 'curl -fs http://localhost:9200/_cluster/health',
    url: (name) => `http://${name}:9200`
  }
} satisfies Record<string, Ready>

/** Só para desenvolver: um broker, sem senha. O computador usa a porta 9092 e os containers, a 29092. */
const kafka = (name: string, port: number): Ready => ({
  image: 'apache/kafka:4.3.2',
  port: 9092,
  environment: {
    KAFKA_NODE_ID: '1',
    KAFKA_PROCESS_ROLES: 'broker,controller',
    KAFKA_LISTENERS: 'HOST://:9092,DOCKER://:29092,CONTROLLER://:9093',
    KAFKA_ADVERTISED_LISTENERS: `HOST://localhost:${port},DOCKER://${name}:29092`,
    KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: 'HOST:PLAINTEXT,DOCKER:PLAINTEXT,CONTROLLER:PLAINTEXT',
    KAFKA_INTER_BROKER_LISTENER_NAME: 'DOCKER',
    KAFKA_CONTROLLER_LISTENER_NAMES: 'CONTROLLER',
    KAFKA_CONTROLLER_QUORUM_VOTERS: '1@localhost:9093',
    KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: '1',
    KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: '1',
    KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: '1'
  },
  health: '/opt/kafka/bin/kafka-broker-api-versions.sh --bootstrap-server localhost:9092',
  url: (host) => `${host}:29092`
})

/** Serviços que o LocalStack imita, com o nome que ele usa. */
const LOCALSTACK: Record<string, string> = {
  sqs: 'sqs',
  sns: 'sns',
  s3: 's3',
  dynamodb: 'dynamodb',
  eventbridge: 'events',
  'step-functions': 'stepfunctions',
  kinesis: 'kinesis',
  ses: 'ses',
  'secrets-manager': 'secretsmanager',
  kms: 'kms'
}

const BY_SERVICE: Record<string, keyof typeof READY | 'kafka'> = {
  rds: 'postgres',
  aurora: 'postgres',
  redshift: 'postgres',
  documentdb: 'mongo',
  elasticache: 'redis',
  memorydb: 'redis',
  opensearch: 'opensearch',
  mq: 'rabbitmq',
  msk: 'kafka'
}

const APPS = new Set([
  'ec2',
  'lambda',
  'app-runner',
  'beanstalk',
  'batch',
  'fargate',
  'ecs',
  'eks',
  'glue'
])

type Role = keyof typeof READY | 'kafka' | 'localstack' | 'app' | 'skip'

function roleOf({ node, service }: Part): Role {
  const label = node.label.toLowerCase()
  // O nome diz mais que o serviço: "Aurora MySQL" não é PostgreSQL
  if (node.kind === 'database' && (!service || service === 'rds' || service === 'aurora')) {
    if (/mysql|maria/.test(label)) return 'mysql'
    if (/mongo/.test(label)) return 'mongo'
    if (/elastic|opensearch/.test(label)) return 'opensearch'
    return 'postgres'
  }
  if (service) {
    if (LOCALSTACK[service]) return 'localstack'
    if (APPS.has(service)) return 'app'
    return BY_SERVICE[service] ?? 'skip'
  }
  if (node.kind === 'cache') return 'redis'
  if (node.kind === 'queue') return /kafka|evento|event/.test(label) ? 'kafka' : 'rabbitmq'
  return node.kind === 'service' || node.kind === 'module' ? 'app' : 'skip'
}

type Service = Record<string, unknown>

/** Ambiente de desenvolvimento com as peças do desenho. Cada serviço seu espera um Dockerfile. */
export function toCompose(drawing: Drawing, title: string): Generated {
  const parts = partsOf(drawing, '-')
  const roles = new Map(parts.map((part) => [part.node.id, roleOf(part)]))
  const byId = new Map(parts.map((part) => [part.node.id, part]))
  const role = (part: Part): Role => roles.get(part.node.id)!
  const names = new Set(parts.map((part) => part.name))
  const localstack = names.has('localstack') ? 'localstack-aws' : 'localstack'

  const services: Record<string, Service> = {}
  const volumes: Record<string, null> = {}
  const ports = new Set<number>()
  const freePort = (wanted: number): number => {
    let port = wanted
    while (ports.has(port)) port++
    ports.add(port)
    return port
  }
  /** Nome do serviço que os outros esperam ficar pronto, e como falar com ele */
  const addresses = new Map<string, string>()

  for (const part of parts) {
    const kind = role(part)
    if (kind === 'app' || kind === 'skip' || kind === 'localstack') continue
    const port = freePort(kind === 'kafka' ? 9092 : READY[kind].port)
    const ready: Ready = kind === 'kafka' ? kafka(part.name, port) : READY[kind]
    addresses.set(part.node.id, ready.url(part.name))
    services[part.name] = {
      image: ready.image,
      restart: 'unless-stopped',
      // Só este computador alcança a porta
      ports: [`127.0.0.1:${port}:${ready.port}`],
      ...(ready.environment && { environment: ready.environment }),
      ...(ready.volume && { volumes: [`${part.name}-dados:${ready.volume}`] }),
      healthcheck: {
        test: ['CMD-SHELL', ready.health],
        interval: '10s',
        timeout: '10s',
        retries: 10
      }
    }
    if (ready.volume) volumes[`${part.name}-dados`] = null
  }

  const imitated = parts.filter((part) => role(part) === 'localstack')
  if (imitated.length > 0) {
    const list = new Set(imitated.map((part) => LOCALSTACK[part.service!]))
    services[localstack] = {
      image: 'localstack/localstack:4.9',
      restart: 'unless-stopped',
      ports: [`127.0.0.1:${freePort(4566)}:4566`],
      environment: { SERVICES: [...list].sort().join(',') },
      healthcheck: {
        test: ['CMD-SHELL', 'curl -fs http://localhost:4566/_localstack/health'],
        interval: '10s',
        timeout: '10s',
        retries: 10
      }
    }
  }

  /** Com quem a peça fala, atravessando o que não roda local, como um balanceador. */
  const reached = (id: string): Part[] => {
    const seen = new Set([id])
    const found: Part[] = []
    const visit = (from: string): void => {
      for (const edge of drawing.edges) {
        // Quem consome uma fila também precisa do endereço dela
        const other =
          edge.from === from
            ? edge.to
            : edge.to === from && from === id && byId.get(edge.from)?.node.kind === 'queue'
              ? edge.from
              : null
        const part = other && !seen.has(other) ? byId.get(other) : undefined
        if (!part) continue
        seen.add(part.node.id)
        if (role(part) === 'skip') visit(part.node.id)
        else found.push(part)
      }
    }
    visit(id)
    return found
  }

  const apps = parts.filter((part) => role(part) === 'app')
  for (const part of apps) {
    const environment: Record<string, string> = { PORT: '8080' }
    const waits: Record<string, { condition: string }> = {}
    for (const other of reached(part.node.id)) {
      const kind = role(other)
      if (kind === 'localstack') {
        Object.assign(environment, {
          AWS_ENDPOINT_URL: `http://${localstack}:4566`,
          AWS_REGION: 'us-east-1',
          AWS_ACCESS_KEY_ID: 'test',
          AWS_SECRET_ACCESS_KEY: 'test'
        })
        waits[localstack] = { condition: 'service_healthy' }
        continue
      }
      environment[`${envName(other.name)}_URL`] =
        kind === 'app' ? `http://${other.name}:8080` : addresses.get(other.node.id)!
      // Entre os seus serviços não há espera: dois que se chamam travariam a subida
      if (kind !== 'app') waits[other.name] = { condition: 'service_healthy' }
    }
    services[part.name] = {
      build: `./${part.name}`,
      restart: 'unless-stopped',
      ports: [`127.0.0.1:${freePort(8080)}:8080`],
      environment,
      ...(Object.keys(waits).length > 0 && { depends_on: waits })
    }
  }

  const skipped = parts.filter((part) => role(part) === 'skip' && part.node.kind !== 'client')
  const document = {
    services,
    ...(Object.keys(volumes).length > 0 && { volumes })
  }
  const content = `# ${title.replace(/\s+/g, ' ')}\n# Gerado pelo DevForge a partir do diagrama. Serve para desenvolver, não para produção.\n${stringify(document, { lineWidth: 0, nullStr: '', aliasDuplicateObjects: false })}`
  const secrets = [...new Set([...content.matchAll(/\$\{(\w+):\?/g)].map(([, name]) => name))]
  return {
    files: [
      { name: 'compose.yaml', content },
      ...(secrets.length > 0
        ? [
            {
              name: '.env.example',
              content: `# Copie para .env e preencha. Use só letras e números: a senha entra em um endereço.\n${secrets.map((name) => `${name}=\n`).join('')}`
            }
          ]
        : [])
    ],
    notes: [
      apps.length > 0 &&
        `Cada serviço seu precisa de uma pasta com um Dockerfile: ${apps.map((part) => `./${part.name}`).join(', ')}. O programa deve escutar na porta da variável PORT.`,
      imitated.length > 0 &&
        `O LocalStack imita ${listNames(imitated)} neste computador. Crie as filas, tabelas e buckets ao iniciar o seu serviço.`,
      skipped.length > 0 &&
        `Ficaram de fora, porque não rodam em um container: ${listNames(skipped)}.`
    ].filter((note) => note !== false)
  }
}
