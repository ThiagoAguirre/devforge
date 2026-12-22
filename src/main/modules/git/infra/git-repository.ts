import { access, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type {
  GitBranch,
  GitCommit,
  GitCommitDetails,
  GitFile,
  GitFileAction,
  GitStatus,
  GitSync
} from '../../../../shared/git'
import type { FileChange } from '../../../../shared/files'
import { UserError } from '../../../core/errors'
import {
  BRANCH_FORMAT,
  LOG_FORMAT,
  parseBranches,
  parseLog,
  parseRemote,
  parseStatus,
  shortName,
  type RemoteAddress
} from '../domain/parse'
import { git } from './git-cli'

const NETWORK_TIMEOUT_MS = 5 * 60_000
const CLONE_TIMEOUT_MS = 30 * 60_000
const MAX_DIFF = 400_000
const LOG_SIZE = 200
/** Programas que o repositório configura para mostrar diferenças não rodam aqui */
const SAFE_DIFF = ['--no-ext-diff', '--no-textconv', '--no-color']

const isRepository = async (cwd: string): Promise<boolean> => {
  const { code, stdout, stderr } = await git(cwd, ['rev-parse', '--is-inside-work-tree'], {
    accept: [128]
  })
  if (code !== 0 && !/not a git repository/i.test(stderr)) {
    // Outro problema, como dono da pasta, precisa aparecer
    await git(cwd, ['status', '--porcelain'])
  }
  return stdout.trim() === 'true'
}

const topOf = async (cwd: string): Promise<string> =>
  (await git(cwd, ['rev-parse', '--show-toplevel'])).stdout.replace(/\r?\n$/, '')

/** Os caminhos do status partem da raiz, e nenhum símbolo neles vira filtro. */
const literal = (paths: string[]): string[] => paths.map((path) => `:(top,literal)${path}`)

const readFiles = async (cwd: string): Promise<ReturnType<typeof parseStatus>> =>
  parseStatus(
    (
      await git(cwd, [
        '--no-optional-locks',
        'status',
        '--porcelain=v2',
        '--branch',
        '--untracked-files=all',
        '-z'
      ])
    ).stdout
  )

const exists = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false
  )

/** null quando a pasta não é um repositório. */
export async function readStatus(cwd: string): Promise<GitStatus | null> {
  if (!(await isRepository(cwd))) return null
  const [status, remotes, folder] = await Promise.all([
    readFiles(cwd),
    git(cwd, ['remote']),
    git(cwd, ['rev-parse', '--git-dir'])
  ])
  const gitDir = resolve(cwd, folder.stdout.trim())
  const marks = await Promise.all(
    ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD'].map((name) =>
      exists(join(gitDir, name))
    )
  )
  return { ...status, unfinished: marks.includes(true), hasRemote: remotes.stdout.trim() !== '' }
}

export async function createRepository(cwd: string): Promise<void> {
  await git(cwd, ['init'])
}

/** Só valem arquivos que o Git diz que mudaram: o caminho vem da tela. */
async function changed(cwd: string, paths: string[]): Promise<GitFile[]> {
  const { files } = await readFiles(cwd)
  const wanted = new Set(paths)
  const found = files.filter((file) => wanted.has(file.path))
  if (found.length !== wanted.size) {
    throw new UserError('Os arquivos mudaram enquanto a tela estava aberta. Atualize e repita.')
  }
  return found
}

const cut = (diff: string): string =>
  diff.length > MAX_DIFF
    ? `${diff.slice(0, MAX_DIFF)}\n\nDiferença grande demais: mostrei só o começo.`
    : diff

export async function readDiff(cwd: string, path: string, staged: boolean): Promise<string> {
  const [file] = await changed(cwd, [path])
  if (file.untracked) {
    const { stdout } = await git(
      await topOf(cwd),
      ['diff', ...SAFE_DIFF, '--no-index', '--', '/dev/null', path],
      { accept: [1] }
    )
    return cut(stdout)
  }
  const paths = literal(file.from ? [file.from, path] : [path])
  const { stdout } = await git(cwd, [
    'diff',
    ...SAFE_DIFF,
    ...(staged ? ['--cached', '-M'] : []),
    '--',
    ...paths
  ])
  return cut(stdout)
}

export async function changeFiles(
  cwd: string,
  action: GitFileAction,
  paths: string[]
): Promise<void> {
  const files = await changed(cwd, paths)
  // Milhares de caminhos não cabem na linha de comando, então vão pela entrada
  const run = async (args: string[], list: string[]): Promise<void> => {
    if (list.length === 0) return
    await git(cwd, [...args, '--pathspec-from-file=-', '--pathspec-file-nul'], {
      input: literal(list).join('\0')
    })
  }
  if (action === 'stage') return run(['add', '--all'], paths)
  if (action === 'unstage') {
    const all = files.flatMap((file) => [file.path, ...(file.from ? [file.from] : [])])
    const { hasCommits } = await readFiles(cwd)
    // Antes do primeiro commit não há versão anterior para voltar
    return hasCommits
      ? run(['restore', '--staged'], all)
      : run(['rm', '--cached', '-r', '--quiet'], all)
  }
  if (files.some((file) => file.conflicted)) {
    throw new UserError('Resolva o conflito no arquivo antes de descartar.')
  }
  await run(
    ['restore', '--worktree'],
    files.filter((file) => !file.untracked && file.unstaged).map((file) => file.path)
  )
  const fresh = files.filter((file) => file.untracked).map((file) => file.path)
  // O git clean não lê a lista pela entrada
  for (let i = 0; i < fresh.length; i += 50) {
    await git(cwd, ['clean', '--force', '--quiet', '--', ...literal(fresh.slice(i, i + 50))])
  }
}

export async function commit(cwd: string, message: string): Promise<void> {
  await git(cwd, ['commit', '--cleanup=whitespace', '--file=-'], {
    input: message,
    // Um gancho do projeto pode rodar os testes antes do commit
    timeout: NETWORK_TIMEOUT_MS
  })
}

export async function readBranches(cwd: string): Promise<GitBranch[]> {
  const { stdout } = await git(cwd, [
    'for-each-ref',
    '--sort=-committerdate',
    `--format=${BRANCH_FORMAT}`,
    'refs/heads',
    'refs/remotes'
  ])
  return parseBranches(stdout)
}

export async function switchBranch(cwd: string, name: string): Promise<void> {
  const found = (await readBranches(cwd)).find((branch) => branch.name === name)
  if (!found) throw new UserError('Essa branch não existe mais.')
  await git(
    cwd,
    found.remote
      ? ['switch', '--track', '--create', shortName(name), name]
      : ['switch', '--no-guess', name]
  )
}

export async function createBranch(cwd: string, name: string): Promise<void> {
  const { code } = await git(cwd, ['check-ref-format', '--branch', name], { accept: [1, 128] })
  if (code !== 0 || name.startsWith('-')) {
    throw new UserError('Nome inválido. Use letras, números, hífen e barra, sem espaços.')
  }
  await git(cwd, ['switch', '--no-track', '--create', name])
}

/** O próprio Git recusa apagar uma branch com commits que só existem nela. */
export async function removeBranch(cwd: string, name: string): Promise<void> {
  const found = (await readBranches(cwd)).find((branch) => branch.name === name && !branch.remote)
  if (!found) throw new UserError('Essa branch não existe mais.')
  await git(cwd, ['branch', '--delete', '--', name])
}

export async function readLog(cwd: string): Promise<GitCommit[]> {
  const { hasCommits } = await readFiles(cwd)
  if (!hasCommits) return []
  return parseLog(
    (await git(cwd, ['log', `--max-count=${LOG_SIZE}`, `--format=${LOG_FORMAT}`])).stdout
  )
}

/** `hash` já chega conferido: só letras e números. */
export async function readCommit(cwd: string, hash: string): Promise<GitCommitDetails> {
  const [message, diff] = await Promise.all([
    git(cwd, ['show', '--no-patch', '--format=%B', hash]),
    git(cwd, [
      'show',
      ...SAFE_DIFF,
      '--format=',
      '--stat=100',
      '--patch',
      '-m',
      '--first-parent',
      hash
    ])
  ])
  return { message: message.stdout.trim(), diff: cut(diff.stdout.trim()) }
}

export async function sync(cwd: string, action: GitSync, signal: AbortSignal): Promise<void> {
  const options = { signal, timeout: NETWORK_TIMEOUT_MS }
  if (action === 'fetch') return void (await git(cwd, ['fetch', '--prune'], options))
  if (action === 'pull') return void (await git(cwd, ['pull', '--ff-only'], options))
  const { branch, upstream, hasCommits } = await readFiles(cwd)
  if (!hasCommits) throw new UserError('Faça o primeiro commit antes de enviar.')
  if (!branch) throw new UserError('Você está em um commit antigo. Escolha uma branch para enviar.')
  if (upstream) {
    // Com o nome da branch, uma configuração do computador não envia outras junto
    const remote = await git(cwd, ['config', `branch.${branch}.remote`])
    const merge = await git(cwd, ['config', `branch.${branch}.merge`])
    await git(
      cwd,
      ['push', remote.stdout.trim(), `refs/heads/${branch}:${merge.stdout.trim()}`],
      options
    )
    return
  }
  const remotes = (await git(cwd, ['remote'])).stdout.split(/\r?\n/).filter(Boolean)
  if (remotes.length === 0) throw new UserError('Este repositório ainda não tem um servidor.')
  const remote = remotes.includes('origin') ? 'origin' : remotes[0]
  await git(cwd, ['push', '--set-upstream', remote, `refs/heads/${branch}`], options)
}

/** Endereço do servidor da branch atual, ou do origin. */
export async function readRemote(cwd: string): Promise<RemoteAddress | null> {
  if (!(await isRepository(cwd))) return null
  const remotes = (await git(cwd, ['remote'])).stdout.split(/\r?\n/).filter(Boolean)
  if (remotes.length === 0) return null
  const name = remotes.includes('origin') ? 'origin' : remotes[0]
  return parseRemote((await git(cwd, ['remote', 'get-url', name])).stdout)
}

export async function addRemote(cwd: string, url: string): Promise<void> {
  await git(cwd, ['remote', 'add', 'origin', url])
}

/** Baixa para uma pasta nova e devolve o caminho dela. */
export async function clone(
  parent: string,
  name: string,
  url: string,
  signal: AbortSignal
): Promise<string> {
  const path = join(parent, name)
  if (await stat(path).catch(() => null)) {
    throw new UserError(`Já existe uma pasta "${name}" nesse lugar.`)
  }
  await git(parent, ['clone', '--', url, name], { signal, timeout: CLONE_TIMEOUT_MS })
  return path
}

/** Arquivos da pasta que o Git conhece ou conheceria; null quando ela não é um repositório. */
export async function listTracked(cwd: string): Promise<string[] | null> {
  if (!(await isRepository(cwd))) return null
  const list = async (...args: string[]): Promise<string[]> =>
    (await git(cwd, ['ls-files', '-z', ...args])).stdout.split('\0').filter(Boolean)
  const [files, deleted] = await Promise.all([
    list('--cached', '--others', '--exclude-standard', '--deduplicate'),
    list('--deleted')
  ])
  const gone = new Set(deleted)
  return files.filter((path) => !gone.has(path))
}

/** O que mudou desde o último commit, com caminhos a partir de `cwd`, que pode ser uma subpasta. */
export async function readChanges(cwd: string): Promise<Record<string, FileChange>> {
  if (!(await isRepository(cwd))) return {}
  const [{ files }, prefix] = await Promise.all([
    readFiles(cwd),
    git(cwd, ['rev-parse', '--show-prefix'])
  ])
  const start = prefix.stdout.replace(/\r?\n$/, '')
  return Object.fromEntries(
    files
      .filter((file) => file.path.startsWith(start))
      .map((file) => [
        file.path.slice(start.length),
        file.conflicted ? 'conflict' : file.untracked || file.staged === 'A' ? 'new' : 'changed'
      ])
  )
}
