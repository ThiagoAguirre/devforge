import type { GitBranch, GitCommit, GitFile, GitStatus } from '../../../../shared/git'

const letter = (value: string): string | null => (value === '.' ? null : value)

/** Lê `git status --porcelain=v2 --branch -z`. */
export function parseStatus(output: string): Omit<GitStatus, 'unfinished' | 'hasRemote'> {
  const status = {
    branch: null as string | null,
    hasCommits: true,
    upstream: null as string | null,
    ahead: 0,
    behind: 0,
    files: [] as GitFile[]
  }
  const parts = output.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (part.startsWith('# branch.')) {
      const [, key, value] = /^# branch\.(\S+) (.*)$/.exec(part) ?? []
      if (key === 'oid') status.hasCommits = value !== '(initial)'
      if (key === 'head') status.branch = value === '(detached)' ? null : value
      if (key === 'upstream') status.upstream = value
      if (key === 'ab') {
        const [, ahead, behind] = /^\+(\d+) -(\d+)$/.exec(value) ?? []
        status.ahead = Number(ahead)
        status.behind = Number(behind)
      }
      continue
    }
    const kind = part[0]
    if (kind === '?') {
      const path = part.slice(2)
      status.files.push({
        path,
        staged: null,
        unstaged: 'A',
        untracked: true,
        conflicted: false
      })
      continue
    }
    // Campos separados por espaço; o caminho é o último e pode ter espaços
    const fields = { '1': 8, '2': 9, u: 10 }[kind]
    if (!fields) continue
    const cells = part.split(' ')
    const path = cells.slice(fields).join(' ')
    const [x, y] = cells[1]
    const conflicted = kind === 'u'
    status.files.push({
      path,
      ...(kind === '2' && { from: parts[++i] }),
      staged: conflicted ? null : letter(x),
      unstaged: conflicted ? 'U' : letter(y),
      untracked: false,
      conflicted
    })
  }
  return status
}

/** Separador que não aparece em nomes nem em mensagens. */
const CELL = '%x1f'
const END = '%x1e'
const rows = (output: string): string[][] =>
  output
    .split('\x1e')
    .map((row) => row.replace(/^\r?\n/, ''))
    .filter(Boolean)
    .map((row) => row.split('\x1f'))

export const LOG_FORMAT = ['%H', '%s', '%an', '%aI', '%D'].join(CELL) + END

export const parseLog = (output: string): GitCommit[] =>
  rows(output).map(([hash, subject, author, date, refs]) => ({
    hash,
    subject,
    author,
    date,
    refs: refs
      .split(', ')
      .map((ref) => ref.replace(/^HEAD -> /, ''))
      .filter((ref) => ref && ref !== 'HEAD' && !ref.endsWith('/HEAD'))
  }))

// O for-each-ref usa %1f, e não %x1f
export const BRANCH_FORMAT =
  [
    '%(refname)',
    '%(HEAD)',
    '%(contents:subject)',
    '%(committerdate:iso-strict)',
    '%(upstream:track,nobracket)',
    '%(symref)'
  ].join('%1f') + '%1e'

/** Branches daqui e as que só existem no servidor, da mais recente para a mais antiga. */
export function parseBranches(output: string): GitBranch[] {
  const all = rows(output)
    .filter(([, , , , , symref]) => !symref)
    .map(([ref, head, subject, date, track]) => {
      const remote = ref.startsWith('refs/remotes/')
      return {
        name: ref.replace(/^refs\/(heads|remotes)\//, ''),
        current: head === '*',
        remote,
        subject,
        date,
        ahead: Number(/ahead (\d+)/.exec(track)?.[1] ?? 0),
        behind: Number(/behind (\d+)/.exec(track)?.[1] ?? 0)
      }
    })
  const local = new Set(all.filter((item) => !item.remote).map((item) => item.name))
  return all.filter((item) => !item.remote || !local.has(shortName(item.name)))
}

/** origin/feature/x vira feature/x. */
export const shortName = (remoteBranch: string): string =>
  remoteBranch.slice(remoteBranch.indexOf('/') + 1)

export interface RemoteAddress {
  host: string
  /** dono/repositório; no GitLab pode ter subgrupos */
  path: string
}

/** Aceita https://host/dono/repo.git, ssh://git@host:porta/dono/repo e git@host:dono/repo. */
export function parseRemote(url: string): RemoteAddress | null {
  const text = url.trim()
  const scp = /^(?:[\w.-]+@)?([\w.-]+):(?!\/\/)(.+)$/.exec(text)
  let host: string
  let path: string
  // "C:\pasta" e "C:/pasta" são caminhos do Windows, não um servidor chamado C
  if (scp && !/^[a-z]:[\\/]/i.test(text)) [, host, path] = scp
  else {
    if (!/^(https?|ssh|git):\/\//.test(text)) return null
    try {
      const parsed = new URL(text)
      // A porta do SSH não é a do site
      host = text.startsWith('http') ? parsed.host : parsed.hostname
      path = parsed.pathname
    } catch {
      return null
    }
  }
  path = path.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '')
  return /^[\w.~-]+(\/[\w.~-]+)+$/.test(path) ? { host: host.toLowerCase(), path } : null
}

/** Endereços que o app aceita clonar. Formatos como ext:: rodariam um comando. */
export const isCloneUrl = (url: string): boolean =>
  /^(https?|ssh):\/\/[^\s-][^\s]*$/.test(url) || /^[\w.-]+@[\w.-]+:[^\s-][^\s]*$/.test(url)

/** Nome da pasta que o Git criaria. */
export function folderOf(url: string): string {
  const last = url
    .replace(/[/\\]+$/, '')
    .split(/[/:]/)
    .pop()!
  return last.replace(/\.git$/, '').replace(/[^\w.-]/g, '-')
}
