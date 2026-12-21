import { connect, isIP } from 'node:net'
import { connect as secure } from 'node:tls'
import type { KeyInfo, KeyPage, RedisEndpoint } from '../../../shared/redis'
import { UserError } from '../../core/errors'

// Subconjunto RESP2. Apenas comandos definidos aqui podem sair pelo socket.
type Reply = string | Reply[]
const invalid = (): UserError => new UserError('Resposta Redis inválida ou grande demais.')
function parse(data: Buffer, start = 0, depth = 0): [Reply, number] | null {
  const end = data.indexOf('\r\n', start)
  if (end < 0) return null
  const value = data.toString('utf8', start + 1, end)
  let next = end + 2
  const tag = data[start]
  if (tag === 45)
    throw new UserError(
      /NOAUTH|WRONGPASS/.test(value)
        ? 'Confira o usuário e a senha do Redis.'
        : 'Comando recusado. Confira o banco e as permissões de leitura.'
    )
  if (tag === 43 || tag === 58) return [value, next]
  const length = Number(value)
  if (!Number.isSafeInteger(length) || length < 0) throw invalid()
  if (tag === 36) {
    if (next + length + 2 > data.length) return null
    if (data[next + length] !== 13 || data[next + length + 1] !== 10) throw invalid()
    return [data.toString('utf8', next, next + length), next + length + 2]
  }
  if (tag !== 42 || depth > 1 || length > 4096) throw invalid()
  const values: Reply[] = []
  for (let i = 0; i < length; i++) {
    const item = parse(data, next, depth + 1)
    if (!item) return null
    values.push(item[0])
    next = item[1]
  }
  return [values, next]
}

function request(endpoint: RedisEndpoint, commands: string[][]): Promise<Reply[]> {
  const { host, port, tls, user, password, db } = endpoint
  const queue: string[][] = []
  if (password) queue.push(user ? ['AUTH', user, password] : ['AUTH', password])
  if (db) queue.push(['SELECT', String(db)])
  queue.push(...commands)
  return new Promise((resolve, reject) => {
    const socket = tls
      ? secure({ host, port, servername: isIP(host) ? undefined : host })
      : connect({ host, port })
    let buffer: Buffer = Buffer.alloc(0)
    let total = 0
    const results: Reply[] = []
    const fail = (error: UserError): void => {
      clearTimeout(timer)
      socket.destroy()
      reject(error)
    }
    const timer = setTimeout(() => fail(new UserError('Redis não respondeu em 6 segundos.')), 6000)
    const send = (): void => {
      const args = queue[results.length]
      socket.write(
        '*' +
          args.length +
          '\r\n' +
          args.map((arg) => '$' + Buffer.byteLength(arg) + '\r\n' + arg + '\r\n').join('')
      )
    }
    socket.once(tls ? 'secureConnect' : 'connect', send)
    socket.on('error', () =>
      fail(new UserError('Não foi possível conectar ao Redis. Verifique endereço, porta e TLS.'))
    )
    socket.on('end', () => fail(new UserError('Redis encerrou a conexão.')))
    socket.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > 1024 * 1024) return fail(invalid())
      buffer = Buffer.concat([buffer, chunk])
      try {
        const item = parse(buffer)
        if (!item) return
        if (item[1] !== buffer.length) throw invalid()
        results.push(item[0])
        buffer = Buffer.alloc(0)
        if (results.length < queue.length) return send()
        clearTimeout(timer)
        socket.destroy()
        resolve(results.slice(-commands.length))
      } catch (error) {
        fail(error instanceof UserError ? error : invalid())
      }
    })
  })
}

export async function scan(
  endpoint: RedisEndpoint,
  pattern: string,
  cursor: string
): Promise<KeyPage> {
  const [page] = await request(endpoint, [
    ['SCAN', cursor, 'MATCH', pattern || '*', 'COUNT', '100']
  ])
  if (
    !Array.isArray(page) ||
    typeof page[0] !== 'string' ||
    !/^\d{1,20}$/.test(page[0]) ||
    !Array.isArray(page[1])
  )
    throw invalid()
  const keys = page[1].filter(
    (key): key is string => typeof key === 'string' && key.length <= 4096 && !key.includes('\ufffd')
  )
  return { cursor: page[0], keys: [...new Set(keys)], omitted: page[1].length - keys.length }
}

export async function inspect(endpoint: RedisEndpoint, key: string): Promise<KeyInfo> {
  const [type, ttl] = await request(endpoint, [
    ['TYPE', key],
    ['TTL', key]
  ])
  if (typeof type !== 'string' || typeof ttl !== 'string' || !Number.isInteger(Number(ttl)))
    throw invalid()
  let preview: string | null = null
  let truncated = false
  if (type === 'string' && Number(ttl) !== -2) {
    const [value] = await request(endpoint, [['GETRANGE', key, '0', '4096']])
    if (typeof value !== 'string') throw invalid()
    truncated = Buffer.byteLength(value) > 4096
    preview = Buffer.from(value).subarray(0, 4096).toString()
  }
  if (Number(ttl) !== -2 && ['list', 'hash', 'set', 'zset'].includes(type)) {
    const command =
      type === 'list'
        ? ['LRANGE', key, '0', '30']
        : type === 'hash'
          ? ['HSCAN', key, '0', 'COUNT', '30']
          : type === 'set'
            ? ['SSCAN', key, '0', 'COUNT', '30']
            : ['ZRANGE', key, '0', '30', 'WITHSCORES']
    const [page] = await request(endpoint, [command])
    if (!Array.isArray(page)) throw invalid()
    const paged = type === 'hash' || type === 'set'
    const parts = paged ? page[1] : page
    if (!Array.isArray(parts) || parts.some((value) => typeof value !== 'string')) throw invalid()
    const paired = type === 'hash' || type === 'zset'
    if (paired && parts.length % 2 !== 0) throw invalid()
    const step = paired ? 2 : 1
    const lines: string[] = []
    for (let i = 0; i < Math.min(parts.length, 30 * step); i += step) {
      lines.push(
        paired
          ? JSON.stringify(parts[i]) + ' → ' + JSON.stringify(parts[i + 1])
          : JSON.stringify(parts[i])
      )
    }
    truncated = parts.length > 30 * step || (paged && page[0] !== '0')
    preview = lines.join('\n')
  }
  return { type, ttl: Number(ttl), preview, truncated }
}
