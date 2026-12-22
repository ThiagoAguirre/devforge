/** Letra do Git para o que mudou: M alterado, A novo, D apagado, R renomeado… */
export interface GitFile {
  path: string
  /** Nome antigo, quando foi renomeado */
  from?: string
  /** Mudança que já entra no próximo commit */
  staged: string | null
  /** Mudança que ainda está só na pasta */
  unstaged: string | null
  untracked: boolean
  conflicted: boolean
}

export interface GitStatus {
  /** null quando um commit antigo está aberto, fora de qualquer branch */
  branch: string | null
  /** Já existe algum commit */
  hasCommits: boolean
  /** Branch do servidor que esta acompanha */
  upstream: string | null
  ahead: number
  behind: number
  files: GitFile[]
  /** Há um merge, rebase ou parecido pela metade */
  unfinished: boolean
  hasRemote: boolean
}

export interface GitBranch {
  name: string
  current: boolean
  /** Só existe no servidor */
  remote: boolean
  subject: string
  date: string
  ahead: number
  behind: number
}

export interface GitCommit {
  hash: string
  subject: string
  author: string
  date: string
  /** Branches e tags que apontam para ele */
  refs: string[]
}

export interface GitCommitDetails {
  message: string
  diff: string
}

export type GitSync = 'fetch' | 'pull' | 'push'
export type GitFileAction = 'stage' | 'unstage' | 'discard'
