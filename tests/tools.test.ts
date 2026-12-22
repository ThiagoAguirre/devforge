import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { mongoAddress } from '../src/main/modules/database/domain/mongo-address'
import { prepareRequest } from '../src/main/modules/http/domain/prepare'
import { sendHttp } from '../src/main/modules/http/infra/http-client'
import { containerCommand } from '../src/main/modules/terminal/domain/commands'
import { connection, kafkaSource, terminalOpen } from '../src/main/ipc/schemas'
import { parseCurl, toCurl } from '../src/renderer/src/lib/curl'
import { parseMongoUri } from '../src/renderer/src/lib/mongo-uri'
import type { HttpRequest, HttpResponse } from '../src/shared/http'

const request = (part: Partial<HttpRequest>): HttpRequest => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: '',
  method: 'GET',
  url: 'http://localhost/',
  headers: [],
  bodyType: 'none',
  body: '',
  ...part
})

test('O endereço do Atlas preenche a conexão', () => {
  const uri = parseMongoUri('mongodb+srv://ana:p%40ss@c0.abc.mongodb.net/loja?retryWrites=true')!
  assert.equal(uri.host, 'c0.abc.mongodb.net')
  assert.equal(uri.password, 'p@ss')
  assert.equal(uri.ssl, 'verify')
  assert.deepEqual(uri.mongo, { srv: true, authSource: '', replicaSet: '' })
  assert.equal(parseMongoUri('mongodb+srv://ana:<db_password>@c0.abc.mongodb.net/')!.password, '')
  assert.equal(parseMongoUri('localhost'), null)
})

test('O endereço do MongoDB muda com SRV, replica set e vários servidores', () => {
  const at = (text: string): ReturnType<typeof mongoAddress> =>
    mongoAddress({ name: '', kind: 'mongo', readOnly: true, ...parseMongoUri(text)! })
  assert.deepEqual(at('mongodb+srv://c0.abc.net/'), {
    url: 'mongodb+srv://c0.abc.net/',
    direct: false
  })
  assert.deepEqual(at('mongodb://db:27018/'), { url: 'mongodb://db:27018/', direct: true })
  assert.equal(at('mongodb://db/?replicaSet=rs0').direct, false)
  assert.equal(at('mongodb://a:1,b/loja').url, 'mongodb://a:1,b:27017/')
})

test('A conexão Kafka exige um login conhecido', () => {
  const kafka = {
    kind: 'kafka',
    projectId: null,
    name: 'K',
    brokers: 'a:9092',
    user: 'ana',
    ssl: 'off'
  }
  assert.ok(connection.safeParse({ ...kafka, login: 'SCRAM-SHA-512' }).success)
  assert.ok(!connection.safeParse({ ...kafka, login: 'GSSAPI' }).success)
  assert.ok(!kafkaSource.safeParse({ brokers: 'sem porta' }).success)
})

test('O terminal de um container não aceita opções do Docker no lugar do nome', () => {
  assert.ok(terminalOpen.safeParse([null, 'container:abc123']).success)
  assert.ok(!terminalOpen.safeParse([null, 'container:--privileged']).success)
  assert.ok(!terminalOpen.safeParse([null, 'container:a b']).success)
  assert.equal(containerCommand('abc', 'win32').file, 'docker.exe')
})

test('Um comando curl do navegador vira requisição e volta', () => {
  const parsed = parseCurl(`curl 'http://localhost:3000/pedidos' \\
    -H 'Content-Type: application/json' -H "X-Nome: a \\"b\\"" \\
    --data-raw $'{"nome":"D\\'Ávila"}' --compressed`)!
  assert.equal(parsed.method, 'POST')
  assert.equal(parsed.url, 'http://localhost:3000/pedidos')
  assert.equal(parsed.bodyType, 'json')
  assert.equal(parsed.body, `{"nome":"D'Ávila"}`)
  assert.deepEqual(parsed.headers[1], { name: 'X-Nome', value: 'a "b"' })
  assert.deepEqual(parseCurl(toCurl(parsed)), parsed)
  assert.equal(parseCurl('curl -XDELETE http://a/1')!.method, 'DELETE')
  assert.equal(parseCurl('curl -u ana:123 http://a')!.headers[0].value, 'Basic YW5hOjEyMw==')
  assert.equal(parseCurl('wget http://a'), null)
})

test('As variáveis entram no endereço, nos cabeçalhos e no corpo', () => {
  const ready = prepareRequest(
    request({
      method: 'POST',
      url: '{{base}}/pedidos',
      headers: [{ name: 'Authorization', value: 'Bearer {{ token }}' }],
      bodyType: 'json',
      body: '{"t":"{{token}}"}'
    }),
    [
      { name: 'base', value: 'localhost:3000' },
      { name: 'token', value: '$&' }
    ]
  )
  assert.equal(ready.url, 'http://localhost:3000/pedidos')
  assert.deepEqual(ready.headers, [
    ['Authorization', 'Bearer $&'],
    ['Content-Type', 'application/json']
  ])
  assert.equal(ready.body, '{"t":"$&"}')
  assert.throws(() => prepareRequest(request({ url: '{{nada}}' }), []), /\{\{nada\}\}/)
  assert.throws(() => prepareRequest(request({ url: 'file:///etc/passwd' }), []), /http/)
  assert.equal(prepareRequest(request({ bodyType: 'json', body: '{}' }), []).body, undefined)
})

test('O cliente HTTP lê a resposta, corta as enormes e pode ser cancelado', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/lento') return
    if (req.url === '/grande') return res.end('a'.repeat(3 * 1024 * 1024))
    if (req.url === '/binario') return res.end(Buffer.from([1, 0, 2]))
    let body = ''
    req.on('data', (chunk) => (body += chunk))
    req.on('end', () => {
      res.statusCode = 201
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify({ metodo: req.method, tipo: req.headers['content-type'], body }))
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const send = (
    path: string,
    part = {},
    signal = new AbortController().signal
  ): Promise<HttpResponse> => sendHttp(request({ url: base + path, ...part }), [], signal)
  try {
    const created = await send('/', { method: 'POST', bodyType: 'form', body: 'a=1' })
    assert.equal(created.status, 201)
    assert.deepEqual(JSON.parse(created.body!), {
      metodo: 'POST',
      tipo: 'application/x-www-form-urlencoded',
      body: 'a=1'
    })
    const big = await send('/grande')
    assert.ok(big.truncated)
    assert.equal(big.bytes, 2 * 1024 * 1024)
    assert.equal((await send('/binario')).body, null)
    await assert.rejects(send('/lento', {}, AbortSignal.timeout(100)))
    await assert.rejects(
      sendHttp(request({ url: 'http://127.0.0.1:1/' }), [], new AbortController().signal),
      /recusada|falhou|bad port/i
    )
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
