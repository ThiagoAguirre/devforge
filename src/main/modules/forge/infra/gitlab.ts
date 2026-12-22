import type { ForgeCheck } from '../../../../shared/forge'
import { gitlabState, type Forge } from '../domain/forge'
import { createClient, ForgeError } from './forge-client'

const MAX_PULLS = 30

interface Pipeline {
  id: number
  project_id?: number
  status: string
  web_url: string
}

interface MergeRequest {
  iid: number
  title: string
  description: string | null
  draft: boolean
  updated_at: string
  web_url: string
  author: { username: string } | null
  source_branch: string
  target_branch: string
  /** Só vem ao pedir um merge request */
  head_pipeline?: Pipeline | null
}

interface Issue {
  iid: number
  title: string
  updated_at: string
  web_url: string
  author: { username: string } | null
  labels: string[]
}

export function createGitlab(host: string, token: string): Forge {
  const request = createClient(`https://${host}/api/v4`, { 'PRIVATE-TOKEN': token })
  const project = (path: string): string => `/projects/${encodeURIComponent(path)}`
  const one = (path: string, number: number): Promise<MergeRequest> =>
    request<MergeRequest>(`${project(path)}/merge_requests/${number}`)

  return {
    user: async () => (await request<{ username: string }>('/user')).username,
    overview: async (path) => {
      const [repository, list, issues] = await Promise.all([
        request<{ web_url: string; default_branch: string | null }>(project(path)),
        request<MergeRequest[]>(
          `${project(path)}/merge_requests?state=opened&order_by=updated_at&per_page=${MAX_PULLS}`
        ),
        request<Issue[]>(
          `${project(path)}/issues?state=opened&order_by=updated_at&per_page=50`
        ).catch((error: unknown) => {
          // As issues podem estar desligadas no projeto
          if (error instanceof ForgeError && [403, 404].includes(error.status)) return []
          throw error
        })
      ])
      const full = await Promise.all(list.map((item) => one(path, item.iid)))
      return {
        url: repository.web_url,
        defaultBranch: repository.default_branch ?? 'main',
        pulls: full.map((item) => ({
          number: item.iid,
          title: item.title,
          author: item.author?.username ?? '',
          branch: item.source_branch,
          base: item.target_branch,
          draft: item.draft,
          updatedAt: item.updated_at,
          url: item.web_url,
          state: item.head_pipeline ? gitlabState(item.head_pipeline.status) : 'none'
        })),
        issues: issues.map((issue) => ({
          number: issue.iid,
          title: issue.title,
          author: issue.author?.username ?? '',
          labels: issue.labels,
          updatedAt: issue.updated_at,
          url: issue.web_url
        }))
      }
    },
    pull: async (path, number) => {
      const item = await one(path, number)
      const pipeline = item.head_pipeline
      let checks: ForgeCheck[] = []
      if (pipeline) {
        const jobs = await request<{ name: string; status: string; web_url: string }[]>(
          // Em um fork, o pipeline é do outro projeto
          `/projects/${pipeline.project_id ?? encodeURIComponent(path)}/pipelines/${pipeline.id}/jobs?per_page=100`
        ).catch(() => null)
        checks = jobs?.map((job) => ({
          name: job.name,
          state: gitlabState(job.status),
          url: job.web_url
        })) ?? [{ name: 'Pipeline', state: gitlabState(pipeline.status), url: pipeline.web_url }]
      }
      return { body: item.description ?? '', checks }
    },
    create: async (path, { title, body, branch, base, draft }) =>
      (
        await request<MergeRequest>(`${project(path)}/merge_requests`, {
          method: 'POST',
          body: {
            title: draft ? `Draft: ${title}` : title,
            description: body,
            source_branch: branch,
            target_branch: base
          }
        })
      ).web_url
  }
}
