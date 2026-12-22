import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell, type OpenDialogOptions } from 'electron'
import type { Handlers } from '../../shared/api'
import type { AwsSettings } from '../../shared/aws'
import { UserError } from '../core/errors'
import type { Requests } from '../core/requests'
import { findAgent } from '../modules/ai/infra/agent-detector'
import { askAgent } from '../modules/ai/infra/agent-runner'
import { chatPrompt, onlyCode, queryPrompt } from '../modules/ai/domain/prompt'
import { DiagramStore } from '../modules/architecture/application/diagram-store'
import { detectGraph } from '../modules/architecture/infra/graph-builder'
import * as redis from '../modules/redis/client'
import * as aws from '../modules/aws/infra/aws-client'
import type { ConnectionService } from '../modules/connections/application/connection-service'
import type { DatabaseService } from '../modules/database/application/database-service'
import type { Credentials } from '../modules/database/domain/driver'
import { suggestConnection } from '../modules/database/domain/suggest-connection'
import { readComposeFile } from '../modules/docker/infra/compose-reader'
import * as engine from '../modules/docker/infra/docker-engine'
import * as kafka from '../modules/kafka/infra/kafka-client'
import { addKafkaToCompose, detectBroker, LOCAL_BROKER } from '../modules/kafka/infra/kafka-compose'
import { buildOverview } from '../modules/projects/application/project-overview'
import type { ProjectService } from '../modules/projects/application/project-service'
import { detectRunCommands } from '../modules/projects/infra/run-commands'
import { HOME_SCOPE, type SettingsStore } from '../modules/settings/infra/settings-store'
import type { TerminalManager } from '../modules/terminal/infra/terminal-manager'
import * as schemas from './schemas'

export interface Services {
  projects: ProjectService
  terminals: TerminalManager
  requests: Requests
  settings: SettingsStore
  databases: DatabaseService
  connections: ConnectionService
}

const DEFAULT_AWS: AwsSettings = { profile: '', region: 'sa-east-1' }

async function pickFolder(title: string): Promise<string | null> {
  const options: OpenDialogOptions = { title, properties: ['openDirectory', 'createDirectory'] }
  const window = BrowserWindow.getFocusedWindow()
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : result.filePaths[0]
}

async function emptyFolder(): Promise<string> {
  const path = join(app.getPath('userData'), 'agente')
  await mkdir(path, { recursive: true })
  return path
}

/** Comando fixo de cada terminal. Para `run:`, só vale o que foi detectado na pasta agora. */
async function commandFor(path: string, target: string): Promise<string | null> {
  if (target === 'shell') return null
  if (!target.startsWith('run:')) return target
  const id = target.slice('run:'.length)
  const found = (await detectRunCommands(path)).find((item) => item.id === id)
  if (!found) throw new UserError('Não encontrei mais esse comando na pasta do projeto.')
  return found.command
}

/** Valida cada pedido da tela e entrega ao módulo certo. */
export function createHandlers(services: Services): Handlers {
  const { projects, terminals, requests, settings, databases, connections } = services
  const diagrams = new DiagramStore(settings)
  const project = (id: unknown): ReturnType<ProjectService['get']> =>
    projects.get(schemas.projectId.parse(id))

  /** null é a tela inicial, fora de qualquer projeto. */
  const scope = (id: unknown): string => (id === null ? HOME_SCOPE : project(id).id)
  const folder = (id: unknown): string | null => (id === null ? null : project(id).path)
  const brokerList = (address: unknown): string[] =>
    kafka.splitBrokers(schemas.brokers.parse(address))
  const databaseOf = (id: unknown): Credentials => {
    const { connection, password } = connections.database(schemas.uuid.parse(id))
    return { ...connection, password }
  }

  return {
    projects: {
      list: () => projects.list(),
      openFolder: async () => {
        const folder = await pickFolder('Escolha a pasta do projeto')
        return folder ? projects.openFolder(folder) : null
      },
      overview: (id) => {
        const found = project(id)
        projects.markOpened(found)
        return buildOverview(found)
      },
      forget: (id) => {
        const found = project(id)
        terminals.closeProject(found.id)
        projects.forget(found.id)
        settings.clear(found.id)
        return null
      },
      reveal: async (id) => {
        const problem = await shell.openPath(project(id).path)
        if (problem) throw new UserError('Não consegui abrir a pasta do projeto.')
        return null
      },
      changeFolder: async (id) => {
        const found = project(id)
        const chosen = await pickFolder('Escolha a nova pasta do projeto')
        if (!chosen) return null
        const moved = await projects.changeFolder(found.id, chosen)
        // Os terminais abertos ainda estão na pasta antiga
        terminals.closeProject(found.id)
        return moved
      }
    },
    terminal: {
      open: async (...args) => {
        const [id, target, restart] = schemas.terminalOpen.parse(args)
        const found = projects.get(id)
        return terminals.open(found, target, await commandFor(found.path, target), restart)
      }
    },
    connections: {
      list: () => connections.list(),
      save: (input) => {
        const connection = schemas.connection.parse(input)
        if (connection.projectId) projects.get(connection.projectId)
        return connections.save(connection)
      },
      remove: (id) => {
        connections.remove(schemas.uuid.parse(id))
        return null
      },
      test: (input) => connections.test(schemas.connection.parse(input))
    },
    database: {
      suggest: async (id) => {
        const compose = await readComposeFile(project(id).path)
        try {
          return compose && suggestConnection(compose.source)
        } catch {
          return null // compose com erro de sintaxe
        }
      },
      schema: (id) => databases.schema(databaseOf(id)),
      run: (...args) => {
        const [id, text, requestId] = schemas.queryRun.parse(args)
        return requests.run(requestId, (signal) => databases.run(databaseOf(id), text, signal))
      }
    },
    redis: {
      profiles: (id) =>
        schemas.redisProfiles.parse(settings.get(scope(id), 'redis.profiles') ?? []),
      saveProfiles: (id, profiles) => {
        settings.set(scope(id), 'redis.profiles', schemas.redisProfiles.parse(profiles))
        return null
      },
      scan: (...args) => redis.scan(...schemas.redisScan.parse(args)),
      inspect: (...args) => redis.inspect(...schemas.redisInspect.parse(args))
    },
    docker: {
      usage: engine.usage,
      report: engine.report,
      execute: async (input) => {
        const op = schemas.dockerOperation.parse(input)
        if (op.type !== 'build') return engine.execute(op)
        const folder = await pickFolder('Escolha o contexto do build com Dockerfile')
        return folder ? engine.execute(op, folder) : 'Build cancelado'
      },
      containers: (id) => engine.listContainers(folder(id)),
      logs: (id) => engine.containerLogs(schemas.containerId.parse(id)),
      act: async (id, action) => {
        await engine.actOnContainer(
          schemas.containerId.parse(id),
          schemas.containerAction.parse(action)
        )
        return null
      },
      inventory: () => engine.readInventory(),
      networks: (id) => engine.listNetworks(folder(id))
    },
    architecture: {
      detected: (id) => detectGraph(project(id).path),
      diagrams: (id) => diagrams.list(scope(id)),
      saveDiagram: (id, diagram) => {
        diagrams.save(scope(id), schemas.diagram.parse(diagram))
        return null
      },
      removeDiagram: (id, diagramId) => {
        diagrams.remove(scope(id), schemas.uuid.parse(diagramId))
        return null
      }
    },
    checklists: {
      done: (id) => settings.get<string[]>(scope(id), 'checklists') ?? [],
      save: (id, done) => {
        settings.set(scope(id), 'checklists', schemas.checklist.parse(done))
        return null
      }
    },
    kafka: {
      brokers: async (id) => {
        const { id: projectId, path } = project(id)
        const saved = settings.get<string>(projectId, 'kafka.brokers')
        return saved ?? (await detectBroker(path)) ?? LOCAL_BROKER
      },
      connect: (address, id) => {
        const brokers = brokerList(address)
        if (id !== null) settings.set(project(id).id, 'kafka.brokers', brokers.join(','))
        return kafka.readOverview(brokers)
      },
      createTopic: async (address, topic) => {
        await kafka.createTopic(brokerList(address), schemas.newTopic.parse(topic))
        return null
      },
      produce: async (address, message) => {
        await kafka.produce(brokerList(address), schemas.newMessage.parse(message))
        return null
      },
      messages: (address, topic) =>
        kafka.lastMessages(brokerList(address), schemas.topicName.parse(topic)),
      addToCompose: (id) => addKafkaToCompose(project(id).path)
    },
    aws: {
      profiles: () => aws.listProfiles(),
      settings: (id) => settings.get<AwsSettings>(project(id).id, 'aws') ?? DEFAULT_AWS,
      overview: (input, id) => {
        const chosen = schemas.awsSettings.parse(input)
        if (id !== null) settings.set(project(id).id, 'aws', chosen)
        return aws.readAws(chosen)
      },
      metric: (input, target) =>
        aws.readMetric(schemas.awsSettings.parse(input), schemas.awsTarget.parse(target)),
      costs: (input) => aws.readCosts(schemas.awsSettings.parse(input))
    },
    ai: {
      ask: (input, requestId) => {
        const question = schemas.question.parse(input)
        return requests.run(schemas.uuid.parse(requestId), async (signal) => {
          if (question.mode === 'architecture') {
            const prompt =
              'Projete o diagrama pedido abaixo. Não use ferramentas nem leia arquivos. Responda apenas em JSON.\n' +
              question.text
            return { text: await askAgent(await findAgent(), prompt, await emptyFolder(), signal) }
          }
          if (question.mode === 'chat') {
            const found = project(question.projectId)
            const prompt = chatPrompt(question, await buildOverview(found))
            return { text: await askAgent(await findAgent(), prompt, found.path, signal) }
          }
          const { connection } = connections.database(schemas.uuid.parse(question.connectionId))
          const tables = await databases.schema(databaseOf(connection.id))
          const prompt = queryPrompt(question.text, connection, tables)
          // Fora de um projeto o agente roda em uma pasta vazia: ele só precisa do pedido
          const cwd = folder(question.projectId) ?? (await emptyFolder())
          return { text: onlyCode(await askAgent(await findAgent(), prompt, cwd, signal)) }
        })
      }
    },
    requests: {
      cancel: (id) => {
        requests.cancel(schemas.uuid.parse(id))
        return null
      }
    }
  }
}
