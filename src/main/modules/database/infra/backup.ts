import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import type { SslMode } from '../../../../shared/database'
import type { DatabaseId } from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import { docker, parseJsonLines } from '../../docker/infra/docker-cli'
import type { Credentials } from '../domain/driver'
import { mongoAddress } from '../domain/mongo-address'

export const BACKUP_EXTENSION: Record<DatabaseId, string> = {
  postgres: 'sql',
  mysql: 'sql',
  mongo: 'archive'
}

/** Onde rodar: num container deste computador ou nos programas instalados. */
interface Place {
  container: string | null
  host: string
  port: number
}

interface Tool {
  program: string
  args: string[]
  env: Record<string, string>
  /** Texto enviado antes do arquivo; o MongoDB pede a senha assim */
  input?: string
}

type Action = 'backup' | 'restore'

const LOCAL = new Set(['localhost', '127.0.0.1', '::1'])

/**
 * Um banco em container já traz o programa na versão certa, então vale procurar lá antes.
 * Só olha os containers que publicam a porta da conexão.
 */
async function findPlace({ host, port }: Credentials): Promise<Place> {
  const direct = { container: null, host, port }
  if (!LOCAL.has(host.toLowerCase())) return direct
  try {
    const { stdout } = await docker(['ps', '--no-trunc', '--format', 'json'])
    for (const row of parseJsonLines<{ ID: string; Ports: string }>(stdout)) {
      const inside = new RegExp(`:${port}->(\\d+)/tcp`).exec(row.Ports)?.[1]
      if (inside) return { container: row.ID, host: '127.0.0.1', port: Number(inside) }
    }
  } catch {
    // Sem Docker, ficam os programas instalados
  }
  return direct
}

const POSTGRES_SSL: Record<SslMode, Record<string, string>> = {
  off: { PGSSLMODE: 'disable' },
  insecure: { PGSSLMODE: 'require' },
  verify: { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' }
}

/** As senhas vão por variável ou pela entrada, nunca na linha de comando, que outros veem. */
function toolsFor(action: Action, c: Credentials, { host, port }: Place): Tool[] {
  const saving = action === 'backup'
  if (c.kind === 'postgres') {
    const target = ['-h', host, '-p', String(port), '-U', c.user, '-d', c.database, '--no-password']
    return [
      {
        program: saving ? 'pg_dump' : 'psql',
        args: saving
          ? [...target, '--clean', '--if-exists', '--no-owner', '--no-privileges']
          : [...target, '--quiet', '--no-psqlrc', '--single-transaction', '-v', 'ON_ERROR_STOP=1'],
        env: { PGPASSWORD: c.password, ...POSTGRES_SSL[c.ssl] }
      }
    ]
  }
  if (c.kind === 'mysql') {
    const target = ['-h', host, '-P', String(port), '-u', c.user, '--protocol=TCP']
    const options = saving
      ? ['--single-transaction', '--routines', '--triggers', '--no-tablespaces']
      : []
    const env = { MYSQL_PWD: c.password }
    const mysqlSsl = {
      off: [],
      insecure: ['--ssl-mode=REQUIRED'],
      verify: ['--ssl-mode=VERIFY_IDENTITY']
    }
    const mariaSsl = {
      off: [],
      insecure: ['--ssl', '--skip-ssl-verify-server-cert'],
      verify: ['--ssl', '--ssl-verify-server-cert']
    }
    // As imagens novas do MariaDB só têm os programas com o nome dele
    return [
      {
        program: saving ? 'mysqldump' : 'mysql',
        args: [...target, ...mysqlSsl[c.ssl], ...options, c.database],
        env
      },
      {
        program: saving ? 'mariadb-dump' : 'mariadb',
        args: [...target, ...mariaSsl[c.ssl], ...options, c.database],
        env
      }
    ]
  }
  const { url } = mongoAddress({ ...c, host, port })
  return [
    {
      program: saving ? 'mongodump' : 'mongorestore',
      args: [
        `--uri=${url}${c.mongo?.replicaSet && !c.mongo.srv ? `?replicaSet=${encodeURIComponent(c.mongo.replicaSet)}` : ''}`,
        ...(c.user
          ? [`--username=${c.user}`, `--authenticationDatabase=${c.mongo?.authSource || 'admin'}`]
          : []),
        ...(c.ssl === 'off' ? [] : ['--ssl']),
        ...(c.ssl === 'insecure' ? ['--tlsInsecure'] : []),
        ...(saving ? [`--db=${c.database}`] : [`--nsInclude=${c.database}.*`, '--drop']),
        '--archive',
        '--quiet'
      ],
      env: {},
      input: c.user ? `${c.password}\n` : undefined
    }
  ]
}

const INSTALL: Record<DatabaseId, string> = {
  postgres: 'PostgreSQL (pg_dump e psql)',
  mysql: 'MySQL (mysqldump e mysql)',
  mongo: 'MongoDB Database Tools (mongodump e mongorestore)'
}

/** O programa não existe neste lugar; vale tentar o próximo. */
class MissingTool extends Error {}

function explain(program: string, stderr: string): UserError {
  if (/server version mismatch/i.test(stderr)) {
    return new UserError(
      `O ${program} deste computador é mais antigo que o servidor. Instale a mesma versão do banco.`
    )
  }
  if (/access denied|authentication failed|auth error|password authentication/i.test(stderr)) {
    return new UserError('Usuário ou senha incorretos.')
  }
  const last = stderr
    .trim()
    .split('\n')
    .filter((line) => line && !/password from standard input|enter password/i.test(line))
    .slice(-3)
    .join(' ')
  return new UserError(
    `O ${program} falhou: ${last.slice(0, 600) || 'confira o usuário, a senha e o endereço da conexão'}`
  )
}

async function runTool(
  tool: Tool,
  { container }: Place,
  action: Action,
  file: string,
  signal: AbortSignal
): Promise<void> {
  const [program, args] = container
    ? [
        'docker',
        [
          'exec',
          '-i',
          // Só o nome: o Docker pega o valor do ambiente dele
          ...Object.keys(tool.env).flatMap((name) => ['-e', name]),
          container,
          tool.program,
          ...tool.args
        ]
      ]
    : [tool.program, tool.args]
  const child = spawn(program, args, {
    env: { ...process.env, ...tool.env },
    signal,
    windowsHide: true
  })
  let stderr = ''
  child.stderr.on('data', (chunk) => (stderr = (stderr + chunk).slice(-20_000)))
  // Se o programa parar no meio, escrever nele falha; o código de saída conta o motivo
  child.stdin.on('error', () => {})
  const finished = new Promise<number | null>((done, fail) => {
    child.on('error', (error: NodeJS.ErrnoException) =>
      fail(error.code === 'ENOENT' ? new MissingTool() : error)
    )
    child.on('close', done)
  })

  if (tool.input) child.stdin.write(tool.input)
  const transfer =
    action === 'backup'
      ? pipeline(child.stdout, createWriteStream(file, { mode: 0o600 }))
      : pipeline(createReadStream(file), child.stdin)
  if (action === 'backup') child.stdin.end()
  else child.stdout.resume()

  const [exit, copy] = await Promise.allSettled([finished, transfer])
  if (exit.status === 'rejected') throw exit.reason
  if (exit.value === 126 || exit.value === 127) throw new MissingTool()
  if (exit.value !== 0) throw explain(tool.program, stderr)
  if (copy.status === 'rejected') throw copy.reason
}

async function runFirst(
  c: Credentials,
  action: Action,
  file: string,
  signal: AbortSignal
): Promise<void> {
  if (!c.database) throw new UserError('Edite a conexão e informe o nome do banco.')
  const place = await findPlace(c)
  const direct: Place = { container: null, host: c.host, port: c.port }
  for (const where of place.container ? [place, direct] : [direct]) {
    for (const tool of toolsFor(action, c, where)) {
      try {
        return await runTool(tool, where, action, file, signal)
      } catch (error) {
        if (!(error instanceof MissingTool)) throw error
      }
    }
  }
  throw new UserError(
    `Para isso é preciso ter instalados os programas do ${INSTALL[c.kind]}, ou usar o banco em um container deste computador.`
  )
}

export async function backupDatabase(
  c: Credentials,
  file: string,
  signal: AbortSignal
): Promise<void> {
  // Só troca o arquivo escolhido quando o novo está completo
  const partial = `${file}.parcial`
  try {
    await runFirst(c, 'backup', partial, signal)
    await rename(partial, file)
  } finally {
    await rm(partial, { force: true })
  }
}

export async function restoreDatabase(
  c: Credentials,
  file: string,
  signal: AbortSignal
): Promise<void> {
  if (c.readOnly) throw new UserError('Esta conexão é somente leitura.')
  await runFirst(c, 'restore', file, signal)
}
