import { LOCAL } from '../../shared/workspace'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow, dialog, shell, type OpenDialogOptions } from 'electron'
import type { Handlers } from '../../shared/api'
import type { ArchitectureGraph } from '../../shared/architecture'
import type { AwsSettings } from '../../shared/aws'
import { UserError } from '../core/errors'
import type { Requests } from '../core/requests'
import { detectAgents } from '../modules/ai/infra/agent-detector'
import { askAgent } from '../modules/ai/infra/agent-runner'
import { chatPrompt, onlyCode, queryPrompt } from '../modules/ai/domain/prompt'
import { detectGraph } from '../modules/architecture/infra/graph-builder'
import * as redis from '../modules/redis/client'
import * as aws from '../modules/aws/infra/aws-client'
import type { DatabaseService } from '../modules/database/application/database-service'
import { suggestConnection } from '../modules/database/domain/suggest-connection'
import { readComposeFile } from '../modules/docker/infra/compose-reader'
import * as engine from '../modules/docker/infra/docker-engine'
import * as kafka from '../modules/kafka/infra/kafka-client'
import { addKafkaToCompose, detectBroker, LOCAL_BROKER } from '../modules/kafka/infra/kafka-compose'
import { buildOverview } from '../modules/projects/application/project-overview'
import type { ProjectService } from '../modules/projects/application/project-service'
import type { ProjectSettings } from '../modules/settings/infra/project-settings'
import type { TerminalManager } from '../modules/terminal/infra/terminal-manager'
import * as schemas from './schemas'

export interface Services {
  projects: ProjectService
  terminals: TerminalManager
  requests: Requests
  settings: ProjectSettings
  databases: DatabaseService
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

/** Valida cada pedido da tela e entrega ao módulo certo. */
export function createHandlers(services: Services): Handlers {
  const { projects, terminals, requests, settings, databases } = services
  const project = (id: unknown): ReturnType<ProjectService['get']> =>
    projects.get(schemas.projectId.parse(id))

  const scope = (id: unknown): string => (id === LOCAL ? LOCAL : project(id).id)
  const savedBrokers = async (id: unknown): Promise<string> => {
    if (id === LOCAL) return settings.get<string>(LOCAL, 'kafka.brokers') ?? LOCAL_BROKER
    const { id: projectId, path } = project(id)
    return (
      settings.get<string>(projectId, 'kafka.brokers') ?? (await detectBroker(path)) ?? LOCAL_BROKER
    )
  }
  const brokerList = async (id: unknown): Promise<string[]> =>
    (await savedBrokers(id)).split(',').map((item) => item.trim())

  const awsSettings = (id: unknown): AwsSettings =>
    settings.get<AwsSettings>(scope(id), 'aws') ?? DEFAULT_AWS

  return {
    projects: {
      list: () => projects.list(),
      create: (input) => projects.create(schemas.newProject.parse(input)),
      openFolder: async () => {
        const folder = await pickFolder('Abrir pasta do projeto')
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
        return null
      },
      reveal: async (id) => {
        const problem = await shell.openPath(project(id).path)
        if (problem) throw new UserError('Não consegui abrir a pasta do projeto.')
        return null
      },
      pickParent: () => pickFolder('Onde salvar o projeto'),
      defaultParent: () => join(homedir(), 'projects')
    },
    terminal: {
      open: (...args) => {
        const [id, kind, agent, restart] = schemas.terminalOpen.parse(args)
        return terminals.open(projects.get(id), kind, agent, restart)
      }
    },
    database: {
      all: () => databases.all(),
      list: (id) => databases.list(scope(id)),
      suggest: async (id) => {
        if (id === LOCAL) return null
        const compose = await readComposeFile(project(id).path)
        try {
          return compose && suggestConnection(compose.source)
        } catch {
          return null // compose com erro de sintaxe
        }
      },
      save: (input) => {
        const connection = schemas.connection.parse(input)
        scope(connection.projectId)
        return databases.save(connection)
      },
      remove: (id) => {
        databases.remove(schemas.uuid.parse(id))
        return null
      },
      test: (input) => databases.test(schemas.connection.parse(input)),
      schema: (id) => databases.schema(schemas.uuid.parse(id)),
      run: (...args) => {
        const [id, text, requestId] = schemas.queryRun.parse(args)
        return requests.run(requestId, (signal) => databases.run(id, text, signal))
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
      containers: (id) => engine.listContainers(id === LOCAL ? undefined : project(id).path),
      logs: (id) => engine.containerLogs(schemas.containerId.parse(id)),
      act: async (id, action) => {
        await engine.actOnContainer(
          schemas.containerId.parse(id),
          schemas.containerAction.parse(action)
        )
        return null
      },
      inventory: () => engine.readInventory(),
      networks: (id) => engine.listNetworks(id === LOCAL ? undefined : project(id).path)
    },
    architecture: {
      detected: (id) => detectGraph(project(id).path),
      draft: (id) =>
        settings.get<ArchitectureGraph>(scope(id), 'draft') ?? { nodes: [], edges: [] },
      saveDraft: (id, graph) => {
        settings.set(scope(id), 'draft', schemas.graph.parse(graph))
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
      brokers: savedBrokers,
      connect: async (id, address) => {
        const owner = scope(id)
        const brokers = schemas.brokers.parse(address)
        const result = await kafka.readOverview(brokers.split(',').map((item) => item.trim()))
        settings.set(owner, 'kafka.brokers', brokers)
        return result
      },
      createTopic: async (id, topic) => {
        await kafka.createTopic(await brokerList(id), schemas.newTopic.parse(topic))
        return null
      },
      produce: async (id, message) => {
        await kafka.produce(await brokerList(id), schemas.newMessage.parse(message))
        return null
      },
      messages: async (id, topic) =>
        kafka.lastMessages(await brokerList(id), schemas.topicName.parse(topic)),
      addToCompose: (id) => addKafkaToCompose(project(id).path)
    },
    aws: {
      profiles: () => aws.listProfiles(),
      settings: awsSettings,
      overview: async (id, input) => {
        const chosen = schemas.awsSettings.parse(input)
        const owner = scope(id)
        const overview = await aws.readAws(chosen)
        settings.set(owner, 'aws', chosen)
        return overview
      },
      metric: (id, target) => aws.readMetric(awsSettings(id), schemas.awsTarget.parse(target)),
      costs: (id) => aws.readCosts(awsSettings(id))
    },
    ai: {
      installed: () => detectAgents(),
      ask: (input, requestId) => {
        const question = schemas.question.parse(input)
        const found = projects.get(question.projectId)
        return requests.run(schemas.uuid.parse(requestId), async (signal) => {
          if (question.mode === 'chat') {
            const prompt = chatPrompt(question, await buildOverview(found))
            return { text: await askAgent(question.agent, prompt, found.path, signal) }
          }
          const connection = databases.get(schemas.uuid.parse(question.connectionId))
          const tables = await databases.schema(connection.id)
          const prompt = queryPrompt(question.text, connection, tables)
          return { text: onlyCode(await askAgent(question.agent, prompt, found.path, signal)) }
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
