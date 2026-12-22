import { isAbsolute, win32 } from 'node:path'
import { z } from 'zod'
import { MIN_BACKUP_PASSWORD } from '../../shared/app-backup'
import { NODE_KINDS } from '../../shared/architecture'
import { GROUP_KINDS } from '../../shared/diagram'
import { HTTP_BODIES, HTTP_METHODS } from '../../shared/http'
import { isCloneUrl } from '../modules/git/domain/parse'
import { KAFKA_LOGINS } from '../../shared/kafka'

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

export const terminalOpen = z.tuple([
  projectId.nullable(),
  z.union([
    z.literal('shell'),
    agentId,
    z.string().regex(/^run:[a-z-]+$/),
    z.string().regex(/^container:[a-zA-Z0-9][\w.-]*$/)
  ]),
  z.boolean().default(false)
])

export const terminalWrite = z.tuple([z.string().max(200), z.string()])

export const terminalResize = z.tuple([
  z.string().max(200),
  z.int().min(2).max(1000),
  z.int().min(1).max(1000)
])

export const uuid = z.uuid()

export const queryRun = z.tuple([
  uuid,
  z.string().trim().min(1, 'Escreva uma consulta antes de rodar.').max(500_000),
  uuid
])

const cellText = z.string().max(5_000_000).nullable()
const rowValues = z.record(z.string().max(200), cellText)

export const rowChanges = z.tuple([
  uuid,
  z.object({ schema: z.string().max(200), name: z.string().min(1).max(200) }),
  z
    .array(
      z.discriminatedUnion('type', [
        z.object({ type: z.literal('insert'), values: rowValues }),
        z.object({ type: z.literal('update'), key: rowValues, values: rowValues }),
        z.object({ type: z.literal('delete'), key: rowValues })
      ])
    )
    .min(1)
    .max(2000)
])

export const favorites = z
  .array(
    z.object({
      id: uuid,
      name: z.string().trim().min(1, 'Dê um nome à consulta.').max(80),
      text: z.string().max(500_000)
    })
  )
  .max(300)

// Nunca começa com "-", para não ser lido pelo Docker como uma opção
export const containerId = z.string().regex(/^[a-zA-Z0-9][\w.-]*$/)

export const containerAction = z.enum(['start', 'stop', 'restart', 'pause', 'unpause', 'rm'])

export const composeStack = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]*$/)
  .nullable()

export const composeAction = z.enum(['up', 'build', 'pull', 'start', 'stop', 'restart', 'down'])

const elementId = z.string().min(1).max(200)
const side = z.enum(['top', 'right', 'bottom', 'left']).optional()
const longText = z.string().max(5000).optional()

export const path = z.string().max(4096)

/** Arquivos gerados pela tela. Um nome nunca aponta para outra pasta. */
export const codeFiles = z
  .array(
    z.object({
      name: z.string().regex(/^\.?[a-z][a-z.]{0,40}$/),
      content: z.string().max(2_000_000)
    })
  )
  .min(1)
  .max(10)

export const diagram = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1, 'Dê um nome ao diagrama.').max(80),
  type: z.enum(['aws', 'software', 'usecase']),
  updatedAt: z.iso.datetime(),
  nodes: z
    .array(
      z.object({
        id: elementId,
        label: z.string().max(120),
        kind: z.enum([...NODE_KINDS.map((kind) => kind.id), 'actor', 'usecase', 'group']),
        service: z.string().max(40).optional(),
        group: z.enum(GROUP_KINDS).optional(),
        parent: elementId.optional(),
        x: z.number(),
        y: z.number(),
        width: z.number().positive().optional(),
        height: z.number().positive().optional(),
        details: z
          .object({
            goal: longText,
            before: longText,
            main: longText,
            alternatives: longText,
            rules: longText
          })
          .optional(),
        servedBy: z
          .array(z.object({ diagram: z.uuid(), node: elementId }))
          .max(50)
          .optional()
      })
    )
    .max(500),
  edges: z
    .array(
      z.object({
        id: elementId,
        from: elementId,
        to: elementId,
        label: z.string().max(120).optional(),
        dashed: z.boolean().optional(),
        relation: z.enum(['association', 'include', 'extend', 'generalization']).optional(),
        fromSide: side,
        toSide: side
      })
    )
    .max(2000)
})

export const checklist = z.array(z.string().max(80)).max(500)

export const brokers = z
  .string()
  .trim()
  .regex(/^[\w.-]+:\d+(\s*,\s*[\w.-]+:\d+)*$/, 'Use o formato servidor:porta, como localhost:9092.')

const ssl = z.enum(['off', 'verify', 'insecure'])

export const kafkaSource = z.union([z.object({ connectionId: z.uuid() }), z.object({ brokers })])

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
  service: z.enum([
    'ec2',
    'ecs',
    'lambda',
    'rds',
    'dynamodb',
    'sqs',
    'sns',
    'apigateway',
    'cloudfront'
  ]),
  id: z.string().min(1).max(300)
})

export const awsLogs = z.tuple([
  awsSettings,
  z.string().regex(/^[\w./#-]{1,512}$/),
  z.string().trim().max(200)
])

const httpPairs = z
  .array(z.object({ name: z.string().max(200), value: z.string().max(20_000) }))
  .max(100)

const httpRequest = z.object({
  id: z.uuid(),
  name: z.string().trim().max(120),
  method: z.enum(HTTP_METHODS),
  url: z.string().trim().max(8000),
  headers: httpPairs,
  bodyType: z.enum(HTTP_BODIES.map((item) => item.id)),
  body: z.string().max(2_000_000)
})

export const httpCollection = z.object({
  requests: z.array(httpRequest).max(500),
  variables: httpPairs
})

export const httpSend = z.tuple([httpRequest, httpPairs, uuid])

export const question = z.object({
  projectId: projectId.nullable(),
  mode: z.enum(['chat', 'sql', 'architecture']),
  text: z.string().trim().min(1, 'Escreva sua pergunta.').max(10_000),
  connectionId: uuid.optional(),
  history: z.array(z.object({ question: z.string(), answer: z.string() })).max(20)
})

const connectionBase = {
  id: uuid.optional(),
  projectId: projectId.nullable(),
  name: z.string().trim().min(1, 'Dê um nome para a conexão.').max(80)
}

export const connection = z.discriminatedUnion('kind', [
  z.object({
    ...connectionBase,
    kind: z.enum(['postgres', 'mysql', 'mongo']),
    host: z
      .string()
      .trim()
      .regex(/^[\w.:-]+(,[\w.:-]+)*$/, 'O servidor deve ser só o endereço, como localhost.'),
    port: z
      .int('A porta deve ser um número.')
      .min(1, 'Porta inválida.')
      .max(65535, 'Porta inválida.'),
    user: z.string().max(200),
    password: z.string().max(2000).optional(),
    database: z.string().trim().max(200),
    ssl,
    readOnly: z.boolean(),
    mongo: z
      .object({
        srv: z.boolean(),
        authSource: z.string().trim().max(200),
        replicaSet: z.string().trim().max(200)
      })
      .optional()
  }),
  z.object({
    ...connectionBase,
    kind: z.literal('kafka'),
    brokers,
    login: z.enum(KAFKA_LOGINS.map((item) => item.id)),
    user: z.string().trim().max(200),
    password: z.string().max(2000).optional(),
    ssl
  }),
  z.object({ ...connectionBase, kind: z.literal('aws'), ...awsSettings.shape })
])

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

export const gitDiff = z.tuple([path.min(1), z.boolean()])
export const gitFiles = z.tuple([
  z.enum(['stage', 'unstage', 'discard']),
  z.array(path.min(1)).min(1).max(50_000)
])
export const gitMessage = z.string().trim().min(1, 'Escreva a mensagem do commit.').max(20_000)
export const gitBranch = z.string().trim().min(1, 'Dê um nome à branch.').max(200)
export const gitHash = z.string().regex(/^[0-9a-f]{7,64}$/)
export const gitSync = z.enum(['fetch', 'pull', 'push'])
export const gitUrl = z
  .string()
  .trim()
  .max(2000)
  .refine(isCloneUrl, 'Cole o endereço do repositório, como https://github.com/dono/projeto.git.')

const forgeHost = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9.-]*(:\d{1,5})?$/, 'Informe só o servidor, como gitlab.com.')
export const forgeConnect = z.tuple([
  forgeHost,
  z.enum(['github', 'gitlab']),
  // Um token é só letras e símbolos simples; uma quebra de linha viraria outro cabeçalho
  z
    .string()
    .trim()
    .regex(/^[\w.=+/~-]{8,1000}$/, 'Este token parece incompleto. Copie e cole de novo.')
])
export const forgeServer = forgeHost
export const forgeNumber = z.int().positive()
export const forgePull = z.object({
  title: z.string().trim().min(1, 'Dê um título.').max(250),
  body: z.string().max(60_000),
  branch: z.string().min(1).max(250),
  base: z.string().trim().min(1, 'Informe a branch de destino.').max(250),
  draft: z.boolean()
})

export const flag = z.boolean()
export const anyPassword = z.string().max(1000).nullable()
export const backupPassword = z
  .string()
  .min(MIN_BACKUP_PASSWORD, `Use uma senha de pelo menos ${MIN_BACKUP_PASSWORD} caracteres.`)
  .max(1000)
  .nullable()

/** Conteúdo de um backup do app. Vem de um arquivo, então nada nele é confiável. */
export const backupContent = z
  .object({
    projects: z
      .array(
        z.object({
          id: uuid,
          name: z.string().min(1).max(500),
          path: z
            .string()
            .max(4096)
            .refine((value) => isAbsolute(value) || win32.isAbsolute(value)),
          description: z.string().max(5000),
          agent: agentId.nullable(),
          createdAt: z.iso.datetime(),
          lastOpenedAt: z.iso.datetime()
        })
      )
      .max(2000),
    connections: z.array(connection.and(z.object({ id: uuid }))).max(2000),
    favorites: z.array(z.object({ connectionId: uuid, items: favorites })).max(2000),
    scopes: z
      .array(
        z.object({
          /** null é a tela inicial */
          projectId: uuid.nullable(),
          diagrams: z.array(diagram).max(200),
          redis: redisProfiles,
          checklists: checklist,
          kafka: kafkaSource.optional(),
          aws: awsSettings.optional(),
          http: httpCollection.optional()
        })
      )
      .max(2001)
  })
  .refine(({ projects, connections, scopes }) => {
    const known = new Set<string | null>([null, ...projects.map((project) => project.id)])
    return [...connections, ...scopes].every((item) => known.has(item.projectId))
  })

/** O módulo de arquivos confere se o caminho fica dentro do projeto */
export const filePaths = z.array(path).max(5000)

export const fileDraft = z.object({
  content: z.string().max(20_000_000, 'O arquivo ficou grande demais para salvar por aqui.'),
  encoding: z.enum(['utf8', 'latin1']),
  version: z.string().max(100).nullable()
})

export const textSearch = z.object({
  text: z.string().min(1, 'Escreva o que procurar.').max(1000),
  matchCase: z.boolean(),
  wholeWord: z.boolean()
})
