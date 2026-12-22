import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { reports, type Report, type Usage, type Operation } from '../../../../shared/docker'
import type {
  Container,
  ContainerAction,
  DockerInventory,
  DockerNetwork
} from '../../../../shared/docker'
import { UserError } from '../../../core/errors'
import { docker, dockerOrFail, explainDocker, parseJsonLines } from './docker-cli'

const LOG_LINES = '500'

interface PsRow {
  ID: string
  Names: string
  Image: string
  Labels?: string
  State: string
  Status: string
  Ports: string
}

interface NetworkInspect {
  Id: string
  Name: string
  Driver: string
  Internal: boolean
  IPAM: { Config: { Subnet?: string }[] | null }
  Containers: Record<string, { Name: string; IPv4Address: string }> | null
}

async function projectContainers(projectPath: string): Promise<Set<string>> {
  // Sem arquivo compose o comando falha: o projeto só não tem containers próprios
  const output = await docker(['compose', 'ps', '--all', '--format', 'json'], { cwd: projectPath })
    .then((result) => result.stdout)
    .catch(() => '')
  return new Set(parseJsonLines<{ Name: string }>(output).map((row) => row.Name))
}

/** Sem pasta de projeto, nenhum container é marcado como do projeto. */
export async function listContainers(projectPath: string | null): Promise<Container[]> {
  const [output, own] = await Promise.all([
    dockerOrFail(['ps', '--all', '--no-trunc', '--format', 'json']),
    projectPath ? projectContainers(projectPath) : new Set<string>()
  ])
  return parseJsonLines<PsRow>(output)
    .map((row) => ({
      id: row.ID,
      name: row.Names,
      image: row.Image,
      group: row.Labels?.split(',')
        .find((l) => l.startsWith('com.docker.compose.project='))
        ?.split('=')[1],
      state: row.State,
      running: row.State === 'running',
      status: row.Status,
      ports: publishedPorts(row.Ports),
      inProject: own.has(row.Names)
    }))
    .sort((a, b) => Number(b.inProject) - Number(a.inProject) || a.name.localeCompare(b.name))
}

/** "0.0.0.0:5432->5432/tcp, [::]:5432->5432/tcp" vira "5432 → 5432" */
export function publishedPorts(ports: string): string {
  const found = [...ports.matchAll(/:(\d+(?:-\d+)?)->(\d+(?:-\d+)?)/g)]
  return [...new Set(found.map(([, host, inside]) => `${host} → ${inside}`))].join(', ')
}

export async function containerLogs(id: string): Promise<string> {
  try {
    const { stdout, stderr } = await docker(['logs', '--tail', LOG_LINES, id], { timeout: 15_000 })
    // O Docker separa as duas saídas do programa; juntas perdem só a ordem entre elas
    return (stdout + stderr).trimEnd()
  } catch (error) {
    throw new UserError(`${explainDocker(error)}.`)
  }
}

export async function actOnContainer(id: string, action: ContainerAction): Promise<void> {
  await dockerOrFail([action, id], { timeout: 60_000 })
}

export async function readInventory(): Promise<DockerInventory> {
  const [images, volumes] = await Promise.all([
    dockerOrFail(['images', '--format', 'json']),
    dockerOrFail(['volume', 'ls', '--format', 'json'])
  ])
  return {
    images: parseJsonLines<Record<string, string>>(images).map((image) => ({
      id: image.ID,
      name: `${image.Repository}:${image.Tag}`,
      size: image.Size,
      created: image.CreatedSince
    })),
    volumes: parseJsonLines<Record<string, string>>(volumes).map((volume) => ({
      name: volume.Name,
      driver: volume.Driver
    }))
  }
}

export async function listNetworks(projectPath: string | null): Promise<DockerNetwork[]> {
  const ids = (await dockerOrFail(['network', 'ls', '--quiet'])).split(/\s+/).filter(Boolean)
  if (ids.length === 0) return []
  const [details, containers] = await Promise.all([
    dockerOrFail(['network', 'inspect', ...ids]),
    listContainers(projectPath)
  ])
  const byName = new Map(containers.map((container) => [container.name, container]))
  return (JSON.parse(details) as NetworkInspect[])
    .map((network) => ({
      id: network.Id,
      name: network.Name,
      driver: network.Driver,
      subnet: network.IPAM.Config?.[0]?.Subnet ?? null,
      internal: network.Internal,
      containers: Object.values(network.Containers ?? {}).map((item) => ({
        name: item.Name,
        ip: item.IPv4Address.split('/')[0],
        ports: byName.get(item.Name)?.ports ?? '',
        inProject: byName.get(item.Name)?.inProject ?? false
      }))
    }))
    .sort((a, b) => b.containers.length - a.containers.length || a.name.localeCompare(b.name))
}

export function parseUsage(output: string): Usage[] {
  return parseJsonLines<Record<string, string>>(output).map((row) => {
    const memory = (row.MemUsage || row.MemUsageBytes || row.PrivateWorkingSet || '—')
      .split('/')[0]
      .trim()
    const [, value, unit] = memory.match(/^([\d.]+)\s*([kmgt]?i?b)$/i) ?? []
    const exponent = 'bkmgt'.indexOf(unit?.[0].toLowerCase())
    return {
      name: row.Name,
      cpu: parseFloat(row.CPUPerc) || 0,
      memory,
      bytes: value ? Number(value) * (/i/i.test(unit) ? 1024 : 1000) ** exponent : 0,
      net: row.NetIO
    }
  })
}
export async function usage(): Promise<Usage[]> {
  return parseUsage(
    await dockerOrFail(['stats', '--no-stream', '--format', '{{json .}}'], { timeout: 15000 })
  )
}
export async function report(key: unknown): Promise<string> {
  if (typeof key !== 'string' || !Object.hasOwn(reports, key))
    throw new UserError('Consulta desconhecida.')
  const args = [...reports[key as Report]]
  if (args[0] !== 'get') return dockerOrFail(args, { timeout: 30000 })
  try {
    const run = promisify(execFile)
    const opts = { timeout: 15000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }
    const context = (await run('kubectl', ['config', 'current-context'], opts)).stdout.trim()
    const res = await run('kubectl', [...args, '--context', context, '--request-timeout=10s'], opts)
    return 'Contexto: ' + context + '\n\n' + (res.stdout || res.stderr)
  } catch (e) {
    const err = e as { stderr?: string }
    throw new UserError(err.stderr?.trim() || 'Confira a instalação do kubectl e o contexto atual.')
  }
}
export function argumentsFor(op: Operation): string[] {
  switch (op.type) {
    case 'run':
      return [
        'run',
        '-d',
        ...(op.name ? ['--name', op.name] : []),
        ...(op.host ? ['-p', '127.0.0.1:' + op.host + ':' + op.port] : []),
        op.value
      ]
    case 'build':
      return ['build', '-t', op.value, '.']
    case 'model':
      return ['model', 'pull', op.value]
    case 'pull':
      return ['pull', op.value]
    case 'removeImage':
      return ['image', 'rm', op.value]
    case 'removeNetwork':
      return ['network', 'rm', op.value]
    case 'removeVolume':
      return ['volume', 'rm', op.value]
    default:
      return [op.type, 'create', op.value]
  }
}
export async function execute(op: Operation, cwd?: string): Promise<string> {
  const output = await dockerOrFail(argumentsFor(op), { cwd, timeout: 900000 })
  return output.trim().split('\n').pop() || 'Concluído.'
}
