import type { CheckState, ForgeCheck } from '../../../../shared/forge'
import { githubState, summarize, type Forge } from '../domain/forge'
import { createClient, ForgeError } from './forge-client'

const MAX_PULLS = 30

interface Pull {
  number: number
  title: string
  body: string | null
  draft: boolean
  updated_at: string
  html_url: string
  user: { login: string } | null
  head: { ref: string; sha: string }
  base: { ref: string }
}

interface Issue {
  number: number
  title: string
  updated_at: string
  html_url: string
  user: { login: string } | null
  labels: (string | { name: string })[]
  pull_request?: unknown
}

export function createGithub(host: string, token: string): Forge {
  const base = host === 'github.com' ? 'https://api.github.com' : `https://${host}/api/v3`
  const request = createClient(base, {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  })

  /** null quando o token não alcança esta parte. */
  const optional = async <T>(path: string): Promise<T | null> => {
    try {
      return await request<T>(path)
    } catch (error) {
      if (error instanceof ForgeError && [403, 404].includes(error.status)) return null
      throw error
    }
  }

  const checksOf = async (path: string, sha: string): Promise<ForgeCheck[]> => {
    const [runs, status] = await Promise.all([
      optional<{
        check_runs: {
          name: string
          status: string
          conclusion: string | null
          html_url: string | null
        }[]
      }>(`/repos/${path}/commits/${sha}/check-runs?per_page=100`),
      // Serviços mais antigos usam este outro formato
      optional<{ statuses: { context: string; state: string; target_url: string | null }[] }>(
        `/repos/${path}/commits/${sha}/status?per_page=100`
      )
    ])
    let checks: ForgeCheck[] | null =
      runs?.check_runs.map((run) => ({
        name: run.name,
        state: githubState(run.status, run.conclusion),
        url: run.html_url
      })) ?? null
    if (!checks) {
      // Alguns tokens veem o GitHub Actions, mas não a lista de verificações
      const actions = await optional<{
        workflow_runs: {
          name: string | null
          status: string | null
          conclusion: string | null
          html_url: string
        }[]
      }>(`/repos/${path}/actions/runs?head_sha=${sha}&per_page=50`)
      checks =
        actions?.workflow_runs.map((run) => ({
          name: run.name ?? 'Workflow',
          state: githubState(run.status, run.conclusion),
          url: run.html_url
        })) ?? null
    }
    if (!checks && !status) return [{ name: 'Verificações', state: 'unknown', url: null }]
    return [
      ...(checks ?? []),
      ...(status?.statuses ?? []).map((item) => ({
        name: item.context,
        state: (item.state === 'success'
          ? 'success'
          : item.state === 'pending'
            ? 'pending'
            : 'failure') as CheckState,
        url: item.target_url
      }))
    ]
  }

  return {
    user: async () => (await request<{ login: string }>('/user')).login,
    overview: async (path) => {
      const [repository, pulls, issues] = await Promise.all([
        request<{ html_url: string; default_branch: string }>(`/repos/${path}`),
        request<Pull[]>(
          `/repos/${path}/pulls?state=open&sort=updated&direction=desc&per_page=${MAX_PULLS}`
        ),
        optional<Issue[]>(`/repos/${path}/issues?state=open&sort=updated&per_page=50`)
      ])
      const states = await Promise.all(
        pulls.map(async (pull) => summarize(await checksOf(path, pull.head.sha)))
      )
      return {
        url: repository.html_url,
        defaultBranch: repository.default_branch,
        pulls: pulls.map((pull, i) => ({
          number: pull.number,
          title: pull.title,
          author: pull.user?.login ?? '',
          branch: pull.head.ref,
          base: pull.base.ref,
          draft: pull.draft,
          updatedAt: pull.updated_at,
          url: pull.html_url,
          state: states[i]
        })),
        // A lista de issues do GitHub também traz os pull requests
        issues: (issues ?? [])
          .filter((issue) => !issue.pull_request)
          .map((issue) => ({
            number: issue.number,
            title: issue.title,
            author: issue.user?.login ?? '',
            labels: issue.labels.map((label) => (typeof label === 'string' ? label : label.name)),
            updatedAt: issue.updated_at,
            url: issue.html_url
          }))
      }
    },
    pull: async (path, number) => {
      const pull = await request<Pull>(`/repos/${path}/pulls/${number}`)
      return { body: pull.body ?? '', checks: await checksOf(path, pull.head.sha) }
    },
    create: async (path, { title, body, branch, base, draft }) =>
      (
        await request<Pull>(`/repos/${path}/pulls`, {
          method: 'POST',
          body: { title, body, head: branch, base, draft }
        })
      ).html_url
  }
}
