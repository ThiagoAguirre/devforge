import { useCallback, useState, type FormEvent } from 'react'
import { ErrorBox } from '../../components/ui'
import { relativeDate } from '../../lib/dates'
import { useAction, useRemote } from '../../lib/remote'
import { matches } from '../../lib/search'

interface BranchesProps {
  projectId: string
  onChanged: () => Promise<void>
}

export function Branches({ projectId, onChanged }: BranchesProps): React.JSX.Element {
  const load = useCallback(() => window.devforge.git.branches(projectId), [projectId])
  const { data, error, reload } = useRemote(load)
  const [name, setName] = useState('')
  const [search, setSearch] = useState('')
  const action = useAction()

  const run = async (
    request: ReturnType<typeof window.devforge.git.switchBranch>
  ): Promise<boolean> => {
    const result = await action.run(request)
    await Promise.all([reload(), onChanged()])
    return result !== null
  }
  const create = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (await run(window.devforge.git.createBranch(projectId, name))) setName('')
  }

  return (
    <>
      <ErrorBox>{action.error ?? error}</ErrorBox>
      <div className="toolbar">
        <input
          type="search"
          aria-label="Procurar branch"
          placeholder="Procurar branch"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <form className="toolbar" onSubmit={create}>
          <input
            aria-label="Nome da nova branch"
            placeholder="nova-branch"
            spellCheck={false}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button className="button" disabled={action.busy || name.trim() === ''}>
            Criar a partir daqui
          </button>
        </form>
      </div>
      <ul className="git-rows">
        {data
          ?.filter((branch) => matches(search, branch.name, branch.subject))
          .map((branch) => (
            <li key={`${branch.remote} ${branch.name}`}>
              <div>
                <strong>{branch.name}</strong>
                {branch.current && <span className="tag">Atual</span>}
                {branch.remote && <span className="tag">Só no servidor</span>}
                {branch.ahead > 0 && <span className="tag">{branch.ahead} para enviar</span>}
                {branch.behind > 0 && <span className="tag">{branch.behind} para baixar</span>}
                <small>
                  {branch.subject} · {relativeDate(branch.date)}
                </small>
              </div>
              {!branch.current && (
                <>
                  {!branch.remote && (
                    <button
                      className="text-button"
                      disabled={action.busy}
                      onClick={() => {
                        if (window.confirm(`Apagar a branch "${branch.name}" deste computador?`)) {
                          void run(window.devforge.git.removeBranch(projectId, branch.name))
                        }
                      }}
                    >
                      Apagar
                    </button>
                  )}
                  <button
                    className="button small"
                    disabled={action.busy}
                    onClick={() =>
                      void run(window.devforge.git.switchBranch(projectId, branch.name))
                    }
                  >
                    {branch.remote ? 'Trazer e abrir' : 'Abrir'}
                  </button>
                </>
              )}
            </li>
          ))}
      </ul>
    </>
  )
}
