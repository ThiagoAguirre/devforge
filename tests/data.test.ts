import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { AppBackup } from '../src/main/modules/app-backup/application/app-backup'
import {
  openBackup,
  parseBackup,
  writeBackup
} from '../src/main/modules/app-backup/domain/backup-file'
import { DiagramStore } from '../src/main/modules/architecture/application/diagram-store'
import type { ConnectionStore } from '../src/main/modules/connections/infra/connection-store'
import { changeStatement } from '../src/main/modules/database/domain/row-changes'
import {
  describeFiles,
  readVariables,
  withVariables
} from '../src/main/modules/environments/domain/env-file'
import { addMissing, readEnvironments } from '../src/main/modules/environments/infra/env-reader'
import type { HttpStore } from '../src/main/modules/http/infra/http-store'
import { SqliteProjectRepository } from '../src/main/modules/projects/infra/sqlite-project-repository'
import { SettingsStore } from '../src/main/modules/settings/infra/settings-store'
import { missingIn, situationOf } from '../src/shared/environments'
import type { Connection, ConnectionFields } from '../src/shared/connections'
import type { Project } from '../src/shared/types'
import type { HttpCollection } from '../src/shared/http'

test('Lê só os nomes do .env, sem confundir uma chave de várias linhas', () => {
  const variables = readVariables(
    'export URL="a=b"\r\n# FORA=1\nVAZIA=   # nota\nASPAS=""\nCHAVE="-----BEGIN\nFALSA=x\nfim"\nDEPOIS=\'x\'\nABERTA="x\nULTIMA=1'
  )
  assert.deepEqual(variables, {
    URL: 'filled',
    VAZIA: 'empty',
    ASPAS: 'empty',
    CHAVE: 'filled',
    DEPOIS: 'filled',
    ABERTA: 'filled',
    ULTIMA: 'filled'
  })
})

test('Acrescentar nomes não mexe no que já existe no .env', () => {
  assert.equal(withVariables('A=1', ['B', 'C']), 'A=1\nB=\nC=\n')
  assert.equal(withVariables('A=1\r\n', ['B']), 'A=1\r\nB=\r\n')
  assert.deepEqual(
    describeFiles(['.env.local', '.env', '.env.example']).map((file) => [file.name, file.base]),
    [
      ['.env.example', null],
      ['.env', null],
      ['.env.local', '.env']
    ]
  )
})

test('Compara as pastas de um projeto e completa só o arquivo pedido', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devforge-env-'))
  try {
    await mkdir(join(root, 'node_modules'))
    await writeFile(join(root, 'node_modules', '.env'), 'X=1')
    await writeFile(join(root, '.env.example'), 'A=\nB=\n')
    await writeFile(join(root, '.env'), 'A=segredo')
    await writeFile(join(root, '.env.local'), 'B=1')
    const [folder, ...others] = await readEnvironments(root)
    assert.equal(others.length, 0)
    assert.doesNotMatch(JSON.stringify(folder), /segredo/)
    const [, env, local] = folder.files
    assert.deepEqual(missingIn(folder, env), ['B'])
    assert.equal(situationOf(folder, local, 'A'), 'inherited')
    await addMissing(root, '', '.env')
    assert.equal(await readFile(join(root, '.env'), 'utf8'), 'A=segredo\nB=\n')
    await assert.rejects(addMissing(root, '..', '.env'), /não existe mais/)
  } finally {
    await rm(root, { recursive: true })
  }
})

test('O backup com senha não abre sem ela nem depois de alterado', async () => {
  const source = await writeBackup({ segredo: 'abc' }, 'senha comprida')
  assert.doesNotMatch(source, /segredo|abc"/)
  const file = parseBackup(source)
  assert.deepEqual(await openBackup(file, 'senha comprida'), { segredo: 'abc' })
  await assert.rejects(openBackup(file, 'outra senha'), /Senha errada/)
  await assert.rejects(openBackup(file, null), /Digite a senha/)
  const changed = JSON.parse(source)
  changed.sealed.data = Buffer.from('outro').toString('base64')
  await assert.rejects(openBackup(changed, 'senha comprida'), /Senha errada/)
  assert.throws(() => parseBackup('{}'), /não é um backup/)
  assert.throws(() => parseBackup('{"app":"devforge","format":99,"content":{}}'), /mais nova/)
})

/** Guarda em memória: as classes de verdade dependem do cofre do sistema. */
interface App {
  backup: AppBackup
  projects: SqliteProjectRepository
  connections: ConnectionStore
  settings: SettingsStore
  http: HttpStore
}

function createApp(): App {
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT, path TEXT UNIQUE, description TEXT,
             agent TEXT, created_at TEXT, last_opened_at TEXT);
           CREATE TABLE settings (scope TEXT, key TEXT, value TEXT, PRIMARY KEY (scope, key))`)
  const saved = new Map<string, { connection: Connection; password: string | null }>()
  const connections = {
    list: () => [...saved.values()].map((item) => item.connection),
    find: (id: string) => saved.get(id)?.connection ?? null,
    password: async (id: string) => {
      const password = saved.get(id)?.password
      if (password == null) throw new Error('sem senha')
      return password
    },
    write: (
      id: string,
      projectId: string | null,
      fields: ConnectionFields,
      password: string | null
    ) => {
      const connection = { ...fields, id, projectId, passwordSaved: password !== null }
      saved.set(id, { connection, password })
      return connection
    }
  } as unknown as ConnectionStore
  const collections = new Map<string, HttpCollection>()
  const http = {
    read: async (scope: string) => collections.get(scope) ?? { requests: [], variables: [] },
    write: (scope: string, collection: HttpCollection) => void collections.set(scope, collection)
  } as unknown as HttpStore
  const settings = new SettingsStore(db)
  const projects = new SqliteProjectRepository(db)
  const backup = new AppBackup(
    db,
    projects,
    connections,
    settings,
    new DiagramStore(settings),
    http,
    async (text) => Buffer.from(text)
  )
  return { backup, projects, connections, settings, http }
}

const uuid = (n: number): string => `11111111-1111-4111-8111-11111111111${n}`
const date = '2026-01-01T00:00:00.000Z'
const project = (id: string, path: string): Project => ({
  ...{ id, name: 'loja', path, description: '', agent: null },
  ...{ createdAt: date, lastOpenedAt: date }
})
const bank = (host: string): ConnectionFields => ({
  ...{ name: 'Banco', kind: 'postgres', host, port: 5432, user: 'u' },
  ...{ database: 'd', ssl: 'off', readOnly: false }
})

test('Exportar e importar traz tudo de volta, com senhas só no arquivo protegido', async () => {
  const from = createApp()
  from.projects.add(project(uuid(1), '/projetos/loja'))
  from.connections.write(uuid(2), uuid(1), bank('localhost'), 'segredo', null)
  from.settings.set(`connection:${uuid(2)}`, 'favorites', [
    { id: uuid(3), name: 'Um', text: 'select 1' }
  ])
  from.http.write(uuid(1), { requests: [], variables: [{ name: 'token', value: 'xyz' }] }, null)
  assert.doesNotMatch(JSON.stringify(await from.backup.collect(false)), /segredo|xyz/)

  // No outro computador a mesma pasta já é um projeto, com outro código
  const to = createApp()
  to.projects.add(project(uuid(9), '/projetos/loja'))
  const content = JSON.parse(JSON.stringify(await from.backup.collect(true)))
  const summary = await to.backup.summarize(content)
  assert.deepEqual(summary.projects, { total: 1, existing: 1 })
  assert.equal(summary.passwords, 1)
  assert.deepEqual(summary.missingFolders, ['/projetos/loja'])
  await to.backup.restore(content, false)
  assert.equal(to.projects.list().length, 1)
  assert.equal(to.connections.find(uuid(2))?.projectId, uuid(9))
  assert.equal(await to.connections.password(uuid(2)), 'segredo')
  assert.equal((await to.http.read(uuid(9))).variables[0].value, 'xyz')
  assert.equal(to.settings.get<unknown[]>(`connection:${uuid(2)}`, 'favorites')?.length, 1)
})

test('Importar não leva a senha salva para outro servidor nem aceita um arquivo danificado', async () => {
  const app = createApp()
  app.connections.write(uuid(2), null, bank('localhost'), 'segredo', null)
  const content = JSON.parse(JSON.stringify(await app.backup.collect(false)))
  content.connections[0].name = 'Outro nome'
  await app.backup.restore(content, false)
  assert.equal(app.connections.find(uuid(2))?.name, 'Banco')
  await app.backup.restore(content, true)
  assert.equal(app.connections.find(uuid(2))?.name, 'Outro nome')
  assert.equal(await app.connections.password(uuid(2)), 'segredo')
  content.connections[0].host = 'outro.exemplo'
  await app.backup.restore(content, true)
  await assert.rejects(app.connections.password(uuid(2)))
  await assert.rejects(app.backup.restore({ projects: [] }, true), /danificado/)
})

test('Alterar uma linha manda os valores à parte do comando', () => {
  const table = { schema: 'public', name: 'a"b' }
  const change = {
    type: 'update' as const,
    key: { id: '1' },
    values: { nome: "x'; DROP TABLE y" }
  }
  const { sql, values } = changeStatement('postgres', table, change)
  assert.match(sql, /^UPDATE "public"\."a""b" SET "nome" = \$1/)
  assert.doesNotMatch(sql, /DROP/)
  assert.deepEqual(values, ["x'; DROP TABLE y", '1'])
})
