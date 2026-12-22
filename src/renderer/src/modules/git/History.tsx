import { useCallback, useState } from 'react'
import type { GitCommit } from '@shared/git'
import { Empty, ErrorBox } from '../../components/ui'
import { fullDate, relativeDate } from '../../lib/dates'
import { useRemote } from '../../lib/remote'
import { matches } from '../../lib/search'
import { DiffView } from './DiffView'

function Commit({
  projectId,
  commit
}: {
  projectId: string
  commit: GitCommit
}): React.JSX.Element {
  const load = useCallback(
    () => window.devforge.git.show(projectId, commit.hash),
    [projectId, commit.hash]
  )
  const { data, error } = useRemote(load)
  return (
    <section className="panel git-diff" aria-label={commit.subject}>
      <div className="git-commit">
        <p>{data?.message ?? commit.subject}</p>
        <small>
          {commit.author} · {fullDate(commit.date)} · <code>{commit.hash.slice(0, 10)}</code>
        </small>
      </div>
      <ErrorBox>{error}</ErrorBox>
      {data && <DiffView diff={data.diff} />}
    </section>
  )
}

export function History({ projectId }: { projectId: string }): React.JSX.Element {
  const load = useCallback(() => window.devforge.git.log(projectId), [projectId])
  const { data, error } = useRemote(load)
  const [search, setSearch] = useState('')
  const [hash, setHash] = useState<string | null>(null)
  const chosen = data?.find((commit) => commit.hash === hash) ?? data?.[0]

  if (data?.length === 0) {
    return <Empty title="Nenhum commit ainda">Faça o primeiro na aba Alterações.</Empty>
  }
  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      <div className="git-changes">
        <div className="git-side">
          <input
            type="search"
            className="git-search"
            aria-label="Procurar commit"
            placeholder="Mensagem, autor ou código"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <ul className="git-lists git-log">
            {data
              ?.filter((item) => matches(search, item.subject, item.author, item.hash))
              .map((item) => (
                <li key={item.hash}>
                  <button
                    aria-current={item.hash === chosen?.hash}
                    onClick={() => setHash(item.hash)}
                  >
                    <strong>{item.subject}</strong>
                    <small>
                      {item.author} · {relativeDate(item.date)}
                    </small>
                    {item.refs.length > 0 && (
                      <span className="git-refs">
                        {item.refs.slice(0, 3).map((ref) => (
                          <span key={ref} className="tag">
                            {ref.replace(/^tag: /, '')}
                          </span>
                        ))}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            {data?.length === 200 && (
              <li className="hint pad">Mostro os 200 commits mais recentes.</li>
            )}
          </ul>
        </div>
        {chosen && <Commit key={chosen.hash} projectId={projectId} commit={chosen} />}
      </div>
    </>
  )
}
