import { isAbsolute } from 'node:path'
import { z } from 'zod'

export const redisEndpoint = z.object({
  host: z
    .string()
    .trim()
    .min(1)
    .max(253)
    .regex(/^[a-zA-Z0-9.:-]+$/),
  port: z.number().int().min(1).max(65535),
  tls: z.boolean(),
  user: z.string().max(256),
  password: z.string().max(4096),
  db: z.number().int().min(0).max(65535)
})
export const redisProfiles = z
  .array(redisEndpoint.omit({ password: true }).extend({ name: z.string().trim().min(1).max(64) }))
  .max(100)
export const redisScan = z.tuple([
  redisEndpoint,
  z.string().max(256),
  z.string().regex(/^\d{1,20}$/)
])
export const redisInspect = z.tuple([redisEndpoint, z.string().max(4096)])

export const projectId = z.uuid()

export const agentId = z.enum(['claude', 'codex'])

export const newProject = z.object({
  name: z
    .string()
    .trim()
    .max(60, 'O nome pode ter no máximo 60 caracteres.')
    .regex(
      /^[a-z0-9][a-z0-9._-]*$/i,
      'No nome, use só letras sem acento, números, ponto, hífen e sublinhado.'
    )
    // Nomes que o Windows não aceita como pasta
    .refine((name) => !/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$|\.$/i.test(name), {
      message: 'O Windows não aceita esse nome de pasta. Escolha outro.'
    }),
  parentPath: z.string().refine(isAbsolute, 'Escolha onde salvar o projeto.'),
  description: z.string().trim().min(1, 'Descreva o que você quer construir.').max(5000),
  stack: z.enum(['node', 'laravel', 'spring', 'fastapi', 'react', 'next']),
  database: z.enum(['postgres', 'mysql', 'mongo']),
  agent: agentId
})

const databaseId = z.enum(['postgres', 'mysql', 'mongo'])

export const terminalOpen = z.tuple([
  projectId,
  z.enum(['shell', 'agent', 'build', 'compose']),
  agentId.default('claude'),
  z.boolean().default(false)
])

export const terminalWrite = z.tuple([z.string().max(200), z.string()])

export const terminalResize = z.tuple([
  z.string().max(200),
  z.int().min(2).max(1000),
  z.int().min(1).max(1000)
])

export const uuid = z.uuid()

export const connection = z.object({
  id: uuid.optional(),
  projectId,
  name: z.string().trim().min(1, 'Dê um nome para a conexão.').max(80),
  kind: databaseId,
  host: z
    .string()
    .trim()
    .regex(/^[\w.:-]+$/, 'O servidor deve ser só o endereço, como localhost.'),
  port: z
    .int('A porta deve ser um número.')
    .min(1, 'Porta inválida.')
    .max(65535, 'Porta inválida.'),
  user: z.string().max(200),
  password: z.string().max(2000).optional(),
  database: z.string().trim().max(200),
  ssl: z.enum(['off', 'verify', 'insecure']),
  readOnly: z.boolean()
})

export const queryRun = z.tuple([
  uuid,
  z.string().trim().min(1, 'Escreva uma consulta antes de rodar.').max(500_000),
  uuid
])

// Nunca começa com "-", para não ser lido pelo Docker como uma opção
export const containerId = z.string().regex(/^[a-zA-Z0-9][\w.-]*$/)

export const containerAction = z.enum(['start', 'stop', 'restart', 'pause', 'unpause', 'rm'])

export const graph = z.object({
  nodes: z
    .array(
      z.object({
        id: z.string().max(200),
        label: z.string().max(120),
        kind: z.enum(['client', 'service', 'module', 'database', 'queue', 'cache', 'external']),
        position: z.object({ x: z.number(), y: z.number() }).optional()
      })
    )
    .max(500),
  edges: z
    .array(
      z.object({
        from: z.string().max(200),
        to: z.string().max(200),
        label: z.string().max(120).optional()
      })
    )
    .max(2000)
})

export const checklist = z.array(z.string().max(80)).max(500)

export const brokers = z
  .string()
  .trim()
  .regex(/^[\w.-]+:\d+(\s*,\s*[\w.-]+:\d+)*$/, 'Use o formato servidor:porta, como localhost:9092.')

export const topicName = z
  .string()
  .trim()
  .regex(/^[\w.-]{1,249}$/, 'No nome do tópico, use letras sem acento, números, ponto, hífen e _.')

export const newTopic = z.object({
  name: topicName,
  partitions: z.int('Informe o número de partições.').min(1).max(100)
})

export const newMessage = z.object({
  topic: topicName,
  key: z.string().max(10_000),
  value: z.string().min(1, 'Escreva a mensagem.').max(900_000)
})

export const awsSettings = z.object({
  profile: z.string().max(200),
  region: z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/, 'Região inválida. Exemplo: sa-east-1.')
})

export const awsTarget = z.object({
  service: z.enum(['ec2', 'rds', 'lambda']),
  id: z.string().min(1).max(300)
})

export const question = z.object({
  projectId,
  agent: agentId,
  mode: z.enum(['chat', 'sql']),
  text: z.string().trim().min(1, 'Escreva sua pergunta.').max(10_000),
  connectionId: uuid.optional(),
  history: z.array(z.object({ question: z.string(), answer: z.string() })).max(20)
})

const image = z
  .string()
  .max(512)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:@/-]*$/, 'Referência de imagem inválida')
const tcp = z.number().int().min(1).max(65535)
export const dockerOperation = z.union([
  z.object({ type: z.enum(['pull', 'build', 'model', 'removeImage']), value: image }),
  z.object({
    type: z.enum(['network', 'volume', 'removeNetwork', 'removeVolume']),
    value: containerId.max(255)
  }),
  z
    .object({
      type: z.literal('run'),
      value: image,
      name: containerId.max(255).optional(),
      host: tcp.optional(),
      port: tcp.optional()
    })
    .refine((o) => !!o.host === !!o.port, 'Informe as duas portas ou deixe ambas vazias')
])
