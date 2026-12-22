import { tmpdir } from 'node:os'
import { dirname, relative } from 'node:path'
import type { ComposeAction, ComposeStack } from '../../../../shared/docker'
import type { ComposeService } from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import { publishedPorts } from './docker-engine'
import { readDocker } from './compose-reader'
import { dockerOrFail, parseJsonLines } from './docker-cli'

/** Baixar e construir imagens pode demorar */
const ACTION_TIMEOUT_MS = 15 * 60_000

const ARGUMENTS: Record<ComposeAction, string[]> = {
  up: ['up', '--detach'],
  build: ['up', '--detach', '--build'],
  pull: ['pull'],
  start: ['start'],
  stop: ['stop'],
  restart: ['restart'],
  // Sem --volumes: os dados dos bancos ficam
  down: ['down']
}
const NEEDS_FILE: ComposeAction[] = ['up', 'build', 'pull']

interface LsRow {
  Name: string
  Status: string
  ConfigFiles: string
}

interface PsRow {
  Service: string
  Image: string
  State: string
  Ports?: string
}

async function servicesOf(name: string): Promise<ComposeService[]> {
  // Fora de qualquer pasta, para não misturar com um arquivo que esteja nela
  const output = await dockerOrFail(['compose', '-p', name, 'ps', '--all', '--format', 'json'], {
    cwd: tmpdir()
  })
  return parseJsonLines<PsRow>(output).map((row) => ({
    name: row.Service,
    image: row.Image,
    ports: publishedPorts(row.Ports ?? '')
      .split(', ')
      .filter(Boolean),
    state: row.State === 'running' ? 'running' : 'stopped'
  }))
}

export async function listStacks(projectPath: string | null): Promise<ComposeStack[]> {
  const [own, output] = await Promise.all([
    projectPath ? readDocker(projectPath) : null,
    dockerOrFail(['compose', 'ls', '--all', '--format', 'json'])
  ])
  const others = parseJsonLines<LsRow>(output).filter(
    (row) =>
      !projectPath ||
      !row.ConfigFiles ||
      relative(projectPath, dirname(row.ConfigFiles.split(',')[0])) !== ''
  )
  const stacks = await Promise.all(
    others.map(async (row): Promise<ComposeStack> => ({
      name: row.Name,
      own: false,
      detail: row.ConfigFiles,
      services: await servicesOf(row.Name).catch(() => []),
      problem: null
    }))
  )
  if (!own?.composeFile) return stacks
  const { composeFile, services, problem } = own
  return [{ name: 'Este projeto', own: true, detail: composeFile, services, problem }, ...stacks]
}

/** `stack` null age no arquivo da pasta do projeto. */
export async function actOnStack(
  projectPath: string | null,
  stack: string | null,
  action: ComposeAction
): Promise<void> {
  if (stack === null && !projectPath) throw new UserError('Abra um projeto para usar o Compose.')
  if (stack !== null && NEEDS_FILE.includes(action)) {
    throw new UserError('Para subir este ambiente, abra a pasta dele como projeto.')
  }
  const target = stack === null ? [] : ['-p', stack]
  await dockerOrFail(['compose', ...target, ...ARGUMENTS[action]], {
    cwd: stack === null ? projectPath! : tmpdir(),
    timeout: ACTION_TIMEOUT_MS
  })
}
