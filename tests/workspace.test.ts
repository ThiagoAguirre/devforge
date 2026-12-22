import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import net from 'node:net'
import { openAppDatabase } from '../src/main/core/database'
import { ProjectService } from '../src/main/modules/projects/application/project-service'
import { SqliteProjectRepository } from '../src/main/modules/projects/infra/sqlite-project-repository'
import { LOCAL } from '../src/shared/workspace'
import { redisProfiles } from '../src/main/ipc/schemas'
import { inspect, scan } from '../src/main/modules/redis/client'
import { matches } from '../src/renderer/src/lib/search'

test('As conexões avulsas sobrevivem à remoção de uma pasta', () => {
  const db = openAppDatabase(':memory:')
  try {
    const repo = new SqliteProjectRepository(db)
    const projects = new ProjectService(repo)
    const now = new Date().toISOString()
    for (const id of ['a', 'b'])
      repo.add({
        name: id,
        path: '/dev/' + id,
        id,
        agent: null,
        description: '',
        createdAt: now,
        lastOpenedAt: now
      })
    const add = db.prepare('INSERT INTO connections VALUES(?,?,?,NULL)')
    add.run('local', null, '{}')
    add.run('pasta', 'a', '{}')
    assert.equal(projects.list().length, 2)
    assert.throws(() => projects.get(LOCAL))
    projects.forget('a')
    assert.deepEqual(
      db
        .prepare('SELECT id FROM connections')
        .all()
        .map((r) => r.id),
      ['local']
    )
  } finally {
    db.close()
  }
})

test('A troca rápida de projetos atualiza o último acesso', () => {
  const db = openAppDatabase(':memory:')
  try {
    const repo = new SqliteProjectRepository(db)
    const projects = new ProjectService(repo)
    const now = new Date(Date.now() - 2000).toISOString()
    repo.add({
      name: 'A',
      path: '/a',
      id: 'a',
      agent: null,
      description: '',
      createdAt: now,
      lastOpenedAt: now
    })
    projects.markOpened(projects.get('a'))
    assert.notEqual(projects.get('a').lastOpenedAt, now)
  } finally {
    db.close()
  }
})

test('Busca aceita vários termos, acentos e números de porta', () => {
  assert.ok(matches('5432 catalogo', 'Catálogo', 5432))
  assert.ok(!matches('docker 80', 'Docker', 6379))
})

const endpoint = {
  host: 'localhost',
  port: 6379,
  tls: false,
  user: 'demo',
  password: 'sample',
  db: 1
}
test('O perfil Redis nunca contém uma senha', () => {
  const [profile] = redisProfiles.parse([{ name: 'Teste', ...endpoint }])
  assert.equal('password' in profile, false)
  assert.throws(() => redisProfiles.parse([{ ...profile, port: 0 }]))
})

test('Redis interpreta pacotes fragmentados, páginas, TTL e prévias sem gravar dados', async (t) => {
  const packets: Record<string, string> = {
    AUTH: '+OK',
    SELECT: '+OK',
    TYPE: '+string',
    TTL: ':127',
    GETRANGE: '$5\r\nhello',
    SCAN: '*2\r\n$1\r\n0\r\n*2\r\n$3\r\nabc\r\n$3\r\nabc',
    LRANGE: '*2\r\n$1\r\na\r\n$1\r\nb',
    HSCAN: '*2\r\n$1\r\n1\r\n*2\r\n$1\r\na\r\n$1\r\nb'
  }
  const seen: string[] = []
  t.mock.method(net, 'connect', () => {
    const socket = Object.assign(new EventEmitter(), {
      destroy: () => undefined,
      write(data: string): void {
        const command = data.split('\r\n')[2]
        seen.push(command)
        const answer = packets[command] + '\r\n'
        setImmediate(() => {
          socket.emit('data', Buffer.from(answer.slice(0, 2)))
          socket.emit('data', Buffer.from(answer.slice(2)))
        })
      }
    })
    setImmediate(() => socket.emit('connect'))
    return socket
  })
  assert.deepEqual(await scan(endpoint, '*', '0'), { keys: ['abc'], cursor: '0', omitted: 0 })
  assert.deepEqual(await inspect(endpoint, 'abc'), {
    type: 'string',
    ttl: 127,
    preview: 'hello',
    truncated: false
  })
  assert.deepEqual(seen, [
    'AUTH',
    'SELECT',
    'SCAN',
    'AUTH',
    'SELECT',
    'TYPE',
    'TTL',
    'AUTH',
    'SELECT',
    'GETRANGE'
  ])
  packets.TYPE = '+list'
  assert.equal((await inspect(endpoint, 'abc')).preview, '"a"\n"b"')
  packets.TYPE = '+hash'
  assert.deepEqual(await inspect(endpoint, 'abc'), {
    type: 'hash',
    ttl: 127,
    preview: '"a" → "b"',
    truncated: true
  })
  packets.AUTH = '-WRONGPASS failed'
  await assert.rejects(scan(endpoint, '*', '0'), /senha/)
})

import { parseUsage, argumentsFor } from '../src/main/modules/docker/infra/docker-engine'
import { dockerOperation } from '../src/main/ipc/schemas'
import { browseQuery } from '../src/renderer/src/lib/sql'
import type { SchemaTable } from '../src/shared/database'
test('Docker soma unidades distintas e aceita CPU multicore', () => {
  const rows = parseUsage(
    ['1.25GiB / 2GiB', '512KiB / 4GiB']
      .map((MemUsage) => JSON.stringify({ MemUsage, CPUPerc: '114.7%', Name: 'api' }))
      .join('\n')
  )
  assert.deepEqual(
    rows.map((r) => r.bytes),
    [1342177280, 524288]
  )
  assert.equal(rows[0].cpu, 114.7)
  assert.deepEqual(parseUsage(''), [])
})
test('Docker valida argumentos e publica a porta apenas no loopback', () => {
  const op = { type: 'run', value: 'nginx:alpine', host: 8080, port: 80 }
  assert.deepEqual(argumentsFor(dockerOperation.parse(op)), [
    'run',
    '-d',
    '-p',
    '127.0.0.1:8080:80',
    'nginx:alpine'
  ])
  for (const bad of [
    { value: '--privileged' },
    { name: '-v' },
    { host: 65536 },
    { port: undefined },
    { type: 'exec' }
  ])
    assert.equal(dockerOperation.safeParse({ ...op, ...bad }).success, false)
})
test('Ver dados ordena pelas chaves e escapa identificadores na paginação', () => {
  const table: SchemaTable = {
    schema: 'public',
    name: 'order',
    type: 'table',
    columns: ['id', 'key'].map((name) => ({ name, type: 'int', primaryKey: true })),
    foreignKeys: []
  }
  assert.equal(
    browseQuery(table, 'postgres', 1),
    'SELECT *\nFROM "public"."order"\nORDER BY "id", "key"\nLIMIT 100 OFFSET 100;'
  )
  assert.ok(browseQuery({ ...table, name: 'a`b' }, 'mysql').includes('`a``b`'))
  assert.match(browseQuery(table, 'postgres', 1, true), /LIMIT 101 OFFSET 100;/)
  assert.equal(JSON.parse(browseQuery(table, 'mongo')).collection, 'order')
})

for (const legacy of [true, false]) {
  test('Migra SQLite v3 com ' + (legacy ? 'projeto reservado' : 'vínculo opcional'), (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'devforge-merge-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const file = join(dir, 'test.db')
    const old = new DatabaseSync(file)
    try {
      old.exec(`CREATE TABLE projects(id TEXT PRIMARY KEY, path TEXT);
        CREATE TABLE connections(id TEXT PRIMARY KEY, project_id TEXT ${legacy ? 'NOT NULL' : ''} REFERENCES projects(id) ON DELETE CASCADE, fields TEXT, password BLOB);
        INSERT INTO projects VALUES('p','/dev/p');
        INSERT INTO connections VALUES('linked','p','{}',NULL);
        PRAGMA user_version = 3;`)
      if (legacy) {
        old.prepare('INSERT INTO projects VALUES(?,?)').run(LOCAL, 'devforge:local')
        old.exec('CREATE TABLE project_settings(project_id TEXT,key TEXT,value TEXT)')
        old.prepare('INSERT INTO project_settings VALUES(?,?,?)').run(LOCAL, 'redis.profiles', '[]')
      } else {
        old.exec('CREATE TABLE settings(scope TEXT,key TEXT,value TEXT,PRIMARY KEY(scope,key))')
        old.prepare('INSERT INTO settings VALUES(?,?,?)').run('home', 'redis.profiles', '[]')
      }
      old
        .prepare('INSERT INTO connections VALUES(?,?,?,?)')
        .run('free', legacy ? LOCAL : null, '{}', Buffer.from([1, 2]))
    } finally {
      old.close()
    }
    const db = openAppDatabase(file)
    try {
      assert.equal(db.prepare('PRAGMA user_version').get()?.user_version, 4)
      assert.equal(db.prepare('SELECT value FROM settings WHERE scope=?').get('home')?.value, '[]')
      assert.equal(
        db.prepare('SELECT project_id FROM connections WHERE id=?').get('linked')?.project_id,
        'p'
      )
      assert.equal(
        db.prepare('SELECT project_id FROM connections WHERE id=?').get('free')?.project_id,
        null
      )
      assert.equal(
        db.prepare('SELECT hex(password) AS bytes FROM connections WHERE id=?').get('free')?.bytes,
        '0102'
      )
      assert.equal(db.prepare('SELECT count(*) AS n FROM projects').get()?.n, 1)
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    } finally {
      db.close()
    }
  })
}

import { evaluate, parseDesign, type Plan } from '../src/renderer/src/modules/architecture/capacity'
const apiModel = (): Plan =>
  parseDesign('{"services":["AWS Lambda","Amazon RDS"],"links":[[0,1],[1,2]]}')
test('AWS calcula a demanda oferecida e não produz tempo estável após saturação', () => {
  const p = apiModel()
  const r = evaluate(p, 12, 100)
  assert.ok(r.scenarios)
  assert.deepEqual(
    r.scenarios.map((x) => x.rate),
    [2, 20, 200, 2000]
  )
  assert.equal(r.limit, 1000)
  assert.equal(r.scenarios[2].latency, null)
  assert.equal(r.scenarios[0].cost, 60)
  assert.equal(r.scenarios[1].peak.i, 2)
})
test('AWS soma caminhos e aplica frequência de consultas e custos variáveis', () => {
  const p = apiModel()
  p.graph.edges.push({ from: '0', to: '2' })
  p.calls = [1, 3, 0.5]
  p.profiles[2].million = 10
  const r = evaluate(p, 60, 10)
  assert.ok(r.scenarios)
  assert.equal(r.scenarios[0].peak.demand, 35)
  assert.equal(r.scenarios[0].cost, 72.6)
})
test('AWS distingue gargalos de CPU, RAM e caminhos desativados', () => {
  const p = apiModel()
  p.calls[1] = 0
  p.profiles[1].cpuMs = 200
  const a = evaluate(p, 60, 10)
  assert.ok(a.scenarios)
  assert.equal(a.ignored.length, 1)
  assert.equal(a.scenarios[0].peak.reason, 'CPU')
  p.profiles[1].ram = 257
  p.profiles[1].mb = 10
  const b = evaluate(p, 60, 10)
  assert.ok(b.scenarios)
  assert.equal(b.scenarios[0].peak.reason, 'RAM')
  assert.equal(b.limit, 5)
})
test('AWS bloqueia ciclos e respostas de IA inválidas', () => {
  const p = apiModel()
  p.graph.edges.push({ from: '2', to: '1' })
  p.calls.push(1)
  assert.match(evaluate(p, 60, 10).error ?? '', /ciclo/)
  assert.throws(() => parseDesign('{"services":["desconhecido"],"links":[[0,1]]}'))
  assert.throws(() => parseDesign('{"services":["AWS Lambda"],"links":[[0,3]]}'))
  assert.throws(() => parseDesign('{"services":["AWS Lambda"],"links":[]}'))
})
