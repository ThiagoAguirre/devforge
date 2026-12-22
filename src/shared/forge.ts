export type ForgeProvider = 'github' | 'gitlab'

export const FORGES: { id: ForgeProvider; label: string; pulls: string; pull: string }[] = [
  { id: 'github', label: 'GitHub', pulls: 'Pull requests', pull: 'pull request' },
  { id: 'gitlab', label: 'GitLab', pulls: 'Merge requests', pull: 'merge request' }
]

/** Conta conectada. O token nunca volta para a tela. */
export interface ForgeAccount {
  host: string
  provider: ForgeProvider
  user: string
  /** false quando o token só vale até fechar o app */
  saved: boolean
}

/** Repositório do projeto no servidor. */
export interface ForgeRepository {
  host: string
  path: string
  /** Pelo nome do servidor; null quando a pessoa precisa dizer qual é */
  provider: ForgeProvider | null
  account: ForgeAccount | null
}

export type CheckState = 'success' | 'failure' | 'pending' | 'none' | 'unknown'

export interface ForgeCheck {
  name: string
  state: CheckState
  url: string | null
}

export interface ForgePull {
  number: number
  title: string
  author: string
  branch: string
  base: string
  draft: boolean
  updatedAt: string
  url: string
  /** Resultado das verificações automáticas */
  state: CheckState
}

export interface ForgeIssue {
  number: number
  title: string
  author: string
  labels: string[]
  updatedAt: string
  url: string
}

export interface ForgeOverview {
  url: string
  defaultBranch: string
  pulls: ForgePull[]
  issues: ForgeIssue[]
}

export interface ForgePullDetails {
  body: string
  checks: ForgeCheck[]
}

export interface NewForgePull {
  title: string
  body: string
  branch: string
  base: string
  draft: boolean
}
