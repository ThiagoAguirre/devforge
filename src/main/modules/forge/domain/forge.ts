import type {
  CheckState,
  ForgeCheck,
  ForgeOverview,
  ForgeProvider,
  ForgePullDetails,
  NewForgePull
} from '../../../../shared/forge'

/** O que o app faz em um servidor de repositórios, seja qual for. */
export interface Forge {
  /** Nome de quem é o dono do token */
  user(): Promise<string>
  overview(path: string): Promise<ForgeOverview>
  pull(path: string, number: number): Promise<ForgePullDetails>
  /** Devolve o endereço do que foi criado */
  create(path: string, input: NewForgePull): Promise<string>
}

/** Pelo nome do servidor; empresas costumam usar algo como gitlab.empresa.com. */
export function guessProvider(host: string): ForgeProvider | null {
  if (host.includes('gitlab')) return 'gitlab'
  return host.includes('github') ? 'github' : null
}

/** Uma falha basta para reprovar, e uma pendência para esperar. */
export function summarize(checks: ForgeCheck[]): CheckState {
  const states = checks.map((check) => check.state)
  for (const state of ['failure', 'pending', 'unknown', 'success'] as const) {
    if (states.includes(state)) return state
  }
  return 'none'
}

/** GitHub: situação e, quando terminou, a conclusão. */
export function githubState(status: string | null, conclusion: string | null): CheckState {
  if (status !== 'completed') return 'pending'
  if (['success', 'neutral', 'skipped'].includes(conclusion ?? '')) return 'success'
  return conclusion ? 'failure' : 'unknown'
}

export function gitlabState(status: string): CheckState {
  if (['success', 'manual', 'skipped'].includes(status)) return 'success'
  if (['failed', 'canceled'].includes(status)) return 'failure'
  return 'pending'
}
