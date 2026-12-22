import { access, mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  shell,
  type OpenDialogOptions,
  type SaveDialogOptions
} from 'electron'
import type { Handlers } from '../../shared/api'
import type { AwsSettings } from '../../shared/aws'
import { PLAIN_KAFKA, type KafkaSource } from '../../shared/kafka'
import { UserError } from '../core/errors'
import type { Requests } from '../core/requests'
import { findAgent } from '../modules/ai/infra/agent-detector'
import { askAgent } from '../modules/ai/infra/agent-runner'
import { chatPrompt, onlyCode, queryPrompt } from '../modules/ai/domain/prompt'
import type { AppBackup } from '../modules/app-backup/application/app-backup'
import {
  openBackup,
  parseBackup,
  writeBackup,
  type BackupFile
} from '../modules/app-backup/domain/backup-file'
import type { DiagramStore } from '../modules/architecture/application/diagram-store'
import { detectGraph } from '../modules/architecture/infra/graph-builder'
import * as redis from '../modules/redis/client'
import * as aws from '../modules/aws/infra/aws-client'
import { readLogs } from '../modules/aws/infra/aws-logs'
import { readMetric } from '../modules/aws/infra/aws-metrics'
import type { ConnectionService } from '../modules/connections/application/connection-service'
import type { DatabaseService } from '../modules/database/application/database-service'
import type { Credentials } from '../modules/database/domain/driver'
import { BACKUP_EXTENSION, backupDatabase, restoreDatabase } from '../modules/database/infra/backup'
import { suggestConnection } from '../modules/database/domain/suggest-connection'
import { readComposeFile } from '../modules/docker/infra/compose-reader'
import { actOnStack, listStacks } from '../modules/docker/infra/compose-stacks'
import * as engine from '../modules/docker/infra/docker-engine'
import { addMissing, readEnvironments } from '../modules/environments/infra/env-reader'
import * as files from '../modules/files/infra/project-files'
import type { HttpStore } from '../modules/http/infra/http-store'
import { sendHttp } from '../modules/http/infra/http-client'
import * as kafka from '../modules/kafka/infra/kafka-client'
import { addKafkaToCompose, detectBroker, LOCAL_BROKER } from '../modules/kafka/infra/kafka-compose'
import { buildOverview } from '../modules/projects/application/project-overview'
import type { ProjectService } from '../modules/projects/application/project-service'
import { detectRunCommands } from '../modules/projects/infra/run-commands'
import type { ForgeAccounts } from '../modules/forge/application/forge-accounts'
import { guessProvider } from '../modules/forge/domain/forge'
import { folderOf, type RemoteAddress } from '../modules/git/domain/parse'
import * as git from '../modules/git/infra/git-repository'
import { HOME_SCOPE, type SettingsStore } from '../modules/settings/infra/settings-store'
import { containerCommand, shellCommand } from '../modules/terminal/domain/commands'
import type { TerminalManager } from '../modules/terminal/infra/terminal-manager'
import * as schemas from './schemas'

export interface Services {
  forges: ForgeAccounts
  backup: AppBackup
  diagrams: DiagramStore
  httpStore: HttpStore
  projects: ProjectService
  terminals: TerminalManager
  requests: Requests
  settings: SettingsStore
  databases: DatabaseService
  connections: ConnectionService
}

const BACKUP_FILTER = [{ name: 'Backup do DevForge', extensions: ['devforge'] }]
const MAX_BACKUP_BYTES = 200 * 1024 * 1024
const DEFAULT_AWS: AwsSettings = { profile: '', region: 'sa-east-1' }

async function pickOpenFile(options: OpenDialogOptions): Promise<string | null> {
  const window = BrowserWindow.getFocusedWindow()
  const result = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options)
  return result.canceled ? null : result.filePaths[0]
}

const pickFolder = (title: string): Promise<string | null> =>
  pickOpenFile({ title, properties: ['openDirectory', 'createDirectory'] })

async function pickSaveFile(options: SaveDialogOptions): Promise<string | null> {
  const window = BrowserWindow.getFocusedWindow()
  const result = window
    ? await dialog.showSaveDialog(window, options)
    : await dialog.showSaveDialog(options)
  return result.canceled ? null : result.filePath
}

/** Pergunta no processo principal, para a tela não decidir sozinha uma troca de arquivos. */
async function confirmed(message: string, detail: string, action: string): Promise<boolean> {
  const options = {
    type: 'warning' as const,
    message,
    detail,
    buttons: [action, 'Cancelar'],
    defaultId: 1,
    cancelId: 1
  }
  const window = BrowserWindow.getFocusedWindow()
  const { response } = window
    ? await dialog.showMessageBox(window, options)
    : await dialog.showMessageBox(options)
  return response === 0
}

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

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
  const { backup, diagrams, httpStore, forges } = services
  /** Arquivo escolhido para importar, e o conteúdo depois de aberto com a senha */
  let chosen: { file: BackupFile; content: unknown } | null = null
  const project = (id: unknown): ReturnType<ProjectService['get']> =>
    projects.get(schemas.projectId.parse(id))

  /** null é a tela inicial, fora de qualquer projeto. */
  const scope = (id: unknown): string => (id === null ? HOME_SCOPE : project(id).id)
  const folder = (id: unknown): string | null => (id === null ? null : project(id).path)
  const kafkaAccess = async (input: unknown): Promise<kafka.KafkaAccess> => {
    const source = schemas.kafkaSource.parse(input)
    if ('connectionId' in source) return connections.kafka(source.connectionId)
    return { ...PLAIN_KAFKA, brokers: source.brokers, password: '' }
  }
  const remoteOf = async (id: unknown): Promise<RemoteAddress> => {
    const remote = await git.readRemote(project(id).path)
    if (!remote) throw new UserError('Este projeto não está em um servidor como GitHub ou GitLab.')
    return remote
  }
  const connectionScope = (id: unknown): string =>
    `connection:${connections.get(schemas.uuid.parse(id)).id}`
  const databaseOf = async (id: unknown): Promise<Credentials> => {
    const { connection, password } = await connections.database(schemas.uuid.parse(id))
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
        const own = connections.list().filter((item) => item.projectId === found.id)
        terminals.closeProject(found.id)
        projects.forget(found.id)
        for (const connection of own) settings.clear(`connection:${connection.id}`)
        settings.clear(found.id)
        httpStore.forget(found.id)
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
        const place = id ? projects.get(id) : { id: HOME_SCOPE, path: homedir() }
        if (target.startsWith('container:')) {
          const container = target.slice('container:'.length)
          const command = containerCommand(container, process.platform)
          return terminals.open(place, target, command, restart)
        }
        if (!id) throw new UserError('Abra um projeto para usar esse terminal.')
        const line = await commandFor(place.path, target)
        const command = shellCommand(line, process.platform, process.env)
        return terminals.open(place, target, command, restart)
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
        settings.clear(connectionScope(id))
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
      schema: async (id) => databases.schema(await databaseOf(id)),
      run: (...args) => {
        const [id, text, requestId] = schemas.queryRun.parse(args)
        return requests.run(requestId, async (signal) =>
          databases.run(await databaseOf(id), text, signal)
        )
      },
      applyChanges: async (...args) => {
        const [id, table, changes] = schemas.rowChanges.parse(args)
        await databases.applyChanges(await databaseOf(id), table, changes)
        return null
      },
      favorites: (id) => settings.get(connectionScope(id), 'favorites') ?? [],
      saveFavorites: (id, favorites) => {
        settings.set(connectionScope(id), 'favorites', schemas.favorites.parse(favorites))
        return null
      },
      backup: async (id, requestId) => {
        const credentials = await databaseOf(id)
        const extension = BACKUP_EXTENSION[credentials.kind]
        const day = new Date().toLocaleDateString('sv-SE')
        const file = await pickSaveFile({
          title: 'Salvar o backup do banco',
          defaultPath: `${credentials.database || credentials.name}-${day}.${extension}`.replace(
            /[\\/:*?"<>|]/g,
            '-'
          )
        })
        if (!file) return null
        await requests.run(schemas.uuid.parse(requestId), (signal) =>
          backupDatabase(credentials, file, signal)
        )
        return file
      },
      restore: async (id, requestId) => {
        const credentials = await databaseOf(id)
        const file = await pickOpenFile({
          title: `Restaurar em ${credentials.name}`,
          filters: [{ name: 'Backup', extensions: [BACKUP_EXTENSION[credentials.kind]] }]
        })
        if (!file) return null
        await requests.run(schemas.uuid.parse(requestId), (signal) =>
          restoreDatabase(credentials, file, signal)
        )
        return file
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
      stacks: (id) => listStacks(folder(id)),
      compose: async (id, stack, action) => {
        await actOnStack(
          folder(id),
          schemas.composeStack.parse(stack),
          schemas.composeAction.parse(action)
        )
        return null
      },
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
      },
      saveCode: async (input) => {
        const files = schemas.codeFiles.parse(input)
        const folder = await pickFolder('Escolha onde salvar')
        if (!folder) return null
        const present: string[] = []
        for (const { name } of files) if (await exists(join(folder, name))) present.push(name)
        if (
          present.length > 0 &&
          !(await confirmed(
            'Trocar os arquivos que já existem?',
            `Nesta pasta já existe ${present.join(', ')}. O conteúdo atual será perdido.`,
            'Trocar'
          ))
        ) {
          return null
        }
        for (const { name, content } of files) await writeFile(join(folder, name), content)
        return folder
      }
    },
    files: {
      list: (id, folders) => files.listFolders(project(id).path, schemas.filePaths.parse(folders)),
      changes: (id) => git.readChanges(project(id).path),
      read: (id, path) => files.readProjectFile(project(id).path, schemas.path.parse(path)),
      versions: (id, paths) => files.readVersions(project(id).path, schemas.filePaths.parse(paths)),
      save: (id, path, draft) =>
        files.saveProjectFile(
          project(id).path,
          schemas.path.parse(path),
          schemas.fileDraft.parse(draft)
        ),
      create: async (id, path, folder) => {
        await files.createItem(
          project(id).path,
          schemas.path.parse(path),
          schemas.flag.parse(folder)
        )
        return null
      },
      move: async (id, from, to) => {
        await files.moveItem(project(id).path, schemas.path.parse(from), schemas.path.parse(to))
        return null
      },
      remove: async (id, path) => {
        const target = await files.locateItem(project(id).path, schemas.path.parse(path))
        await shell.trashItem(target).catch(() => {
          throw new UserError('O sistema não conseguiu mandar isso para a lixeira.')
        })
        return null
      },
      all: (id) => files.listFiles(project(id).path),
      search: (id, search, requestId) => {
        const root = project(id).path
        const wanted = schemas.textSearch.parse(search)
        return requests.run(schemas.uuid.parse(requestId), (signal) =>
          files.searchFiles(root, wanted, signal)
        )
      }
    },
    environments: {
      read: (id) => readEnvironments(project(id).path),
      addMissing: async (id, folder, file) => {
        await addMissing(project(id).path, schemas.path.parse(folder), schemas.path.parse(file))
        return null
      }
    },
    git: {
      status: (id) => git.readStatus(project(id).path),
      init: async (id) => {
        await git.createRepository(project(id).path)
        return null
      },
      diff: (id, ...args) => git.readDiff(project(id).path, ...schemas.gitDiff.parse(args)),
      files: async (id, ...args) => {
        await git.changeFiles(project(id).path, ...schemas.gitFiles.parse(args))
        return null
      },
      commit: async (id, message) => {
        await git.commit(project(id).path, schemas.gitMessage.parse(message))
        return null
      },
      branches: (id) => git.readBranches(project(id).path),
      switchBranch: async (id, name) => {
        await git.switchBranch(project(id).path, schemas.gitBranch.parse(name))
        return null
      },
      createBranch: async (id, name) => {
        await git.createBranch(project(id).path, schemas.gitBranch.parse(name))
        return null
      },
      removeBranch: async (id, name) => {
        await git.removeBranch(project(id).path, schemas.gitBranch.parse(name))
        return null
      },
      log: (id) => git.readLog(project(id).path),
      show: (id, hash) => git.readCommit(project(id).path, schemas.gitHash.parse(hash)),
      sync: async (id, action, requestId) => {
        await requests.run(schemas.uuid.parse(requestId), (signal) =>
          git.sync(project(id).path, schemas.gitSync.parse(action), signal)
        )
        return null
      },
      addRemote: async (id, url) => {
        await git.addRemote(project(id).path, schemas.gitUrl.parse(url))
        return null
      },
      clone: async (input, requestId) => {
        const url = schemas.gitUrl.parse(input)
        const parent = await pickFolder('Escolha onde guardar o projeto')
        if (!parent) return null
        const path = await requests.run(schemas.uuid.parse(requestId), (signal) =>
          git.clone(parent, folderOf(url), url, signal)
        )
        return projects.openFolder(path)
      }
    },
    forge: {
      accounts: () => forges.list(),
      connect: (...args) => forges.add(...schemas.forgeConnect.parse(args)),
      disconnect: (host) => {
        forges.remove(schemas.forgeServer.parse(host))
        return null
      },
      repository: async (id) => {
        const remote = await git.readRemote(project(id).path)
        if (!remote) return null
        const account = forges.find(remote.host)
        return { ...remote, account, provider: account?.provider ?? guessProvider(remote.host) }
      },
      overview: async (id) => {
        const { host, path } = await remoteOf(id)
        return (await forges.open(host)).overview(path)
      },
      pull: async (id, number) => {
        const { host, path } = await remoteOf(id)
        return (await forges.open(host)).pull(path, schemas.forgeNumber.parse(number))
      },
      create: async (id, input) => {
        const { host, path } = await remoteOf(id)
        return (await forges.open(host)).create(path, schemas.forgePull.parse(input))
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
      source: async (id) => {
        const { id: projectId, path } = project(id)
        const saved = settings.get<KafkaSource>(projectId, 'kafka.source')
        const usable =
          saved &&
          (!('connectionId' in saved) ||
            connections.list().some((item) => item.id === saved.connectionId))
        if (usable) return saved
        const brokers = settings.get<string>(projectId, 'kafka.brokers') // versões anteriores
        return { brokers: brokers ?? (await detectBroker(path)) ?? LOCAL_BROKER }
      },
      connect: async (source, id) => {
        const access = await kafkaAccess(source)
        if (id !== null) {
          settings.set(project(id).id, 'kafka.source', schemas.kafkaSource.parse(source))
        }
        return kafka.readOverview(access)
      },
      createTopic: async (source, topic) => {
        await kafka.createTopic(await kafkaAccess(source), schemas.newTopic.parse(topic))
        return null
      },
      produce: async (source, message) => {
        await kafka.produce(await kafkaAccess(source), schemas.newMessage.parse(message))
        return null
      },
      messages: async (source, topic) =>
        kafka.lastMessages(await kafkaAccess(source), schemas.topicName.parse(topic)),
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
        readMetric(schemas.awsSettings.parse(input), schemas.awsTarget.parse(target)),
      logs: (...args) => readLogs(...schemas.awsLogs.parse(args)),
      costs: (input) => aws.readCosts(schemas.awsSettings.parse(input))
    },
    http: {
      collection: (id) => httpStore.read(scope(id)),
      save: async (id, collection) => {
        await httpStore.save(scope(id), schemas.httpCollection.parse(collection))
        return null
      },
      send: (...args) => {
        const [request, variables, requestId] = schemas.httpSend.parse(args)
        return requests.run(requestId, (signal) => sendHttp(request, variables, signal))
      }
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
          const { connection } = await connections.database(
            schemas.uuid.parse(question.connectionId)
          )
          const tables = await databases.schema(await databaseOf(connection.id))
          const prompt = queryPrompt(question.text, connection, tables)
          // Fora de um projeto o agente roda em uma pasta vazia: ele só precisa do pedido
          const cwd = folder(question.projectId) ?? (await emptyFolder())
          return { text: onlyCode(await askAgent(await findAgent(), prompt, cwd, signal)) }
        })
      }
    },
    appBackup: {
      save: async (input) => {
        const password = schemas.backupPassword.parse(input)
        const file = await pickSaveFile({
          title: 'Salvar o backup do DevForge',
          defaultPath: `devforge-${new Date().toISOString().slice(0, 10)}.devforge`,
          filters: BACKUP_FILTER
        })
        if (!file) return null
        // Um backup pela metade não pode tomar o lugar de um bom
        const partial = `${file}.parcial`
        await writeFile(
          partial,
          await writeBackup(await backup.collect(password !== null), password),
          {
            mode: 0o600
          }
        )
        await rename(partial, file)
        return file
      },
      choose: async () => {
        const path = await pickOpenFile({
          title: 'Escolha um backup do DevForge',
          filters: BACKUP_FILTER,
          properties: ['openFile']
        })
        if (!path) return null
        if ((await stat(path)).size > MAX_BACKUP_BYTES) {
          throw new UserError('Este arquivo é grande demais para ser um backup do DevForge.')
        }
        const file = parseBackup(await readFile(path, 'utf8'))
        chosen = { file, content: null }
        return { file: basename(path), sealed: 'sealed' in file, createdAt: file.createdAt }
      },
      preview: async (password) => {
        if (!chosen) throw new UserError('Escolha o arquivo do backup.')
        const current = chosen
        const content = await openBackup(current.file, schemas.anyPassword.parse(password))
        const summary = await backup.summarize(content)
        current.content = content
        return summary
      },
      restore: async (replace) => {
        if (!chosen?.content) throw new UserError('Escolha o arquivo do backup.')
        await backup.restore(chosen.content, schemas.flag.parse(replace))
        chosen = null
        return null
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
