import { useCallback, useState, type FormEvent } from 'react'
import { FORGES } from '@shared/forge'
import type { GitStatus, GitSync } from '@shared/git'
import { Icon } from '../../components/Icon'
import { ErrorBox, Tabs } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { Branches } from './Branches'
import { Changes } from './Changes'
import { ForgePanel } from './ForgePanel'
import { History } from './History'

type Tab = 'changes' | 'branches' | 'history' | 'forge'

const REFRESH_MS = 4000

const count = (total: number, one: string, many: string): string =>
  `${total} ${total === 1 ? one : many}`

/** Branch atual e a troca de commits com o servidor. */
function SyncBar(props: {
  projectId: string
  status: GitStatus
  onChanged: () => Promise<void>
}): React.JSX.Element {
  const { projectId, status, onChanged } = props
  const [running, setRunning] = useState<{ action: GitSync; id: string } | null>(null)
  const [url, setUrl] = useState('')
  const action = useAction()

  const sync = async (kind: GitSync): Promise<void> => {
    const id = crypto.randomUUID()
    setRunning({ action: kind, id })
    await action.run(window.devforge.git.sync(projectId, kind, id))
    setRunning(null)
    await onChanged()
  }
  const addRemote = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (await action.run(window.devforge.git.addRemote(projectId, url))) await onChanged()
  }
  const { ahead, behind, upstream, branch } = status
  const state = !status.hasRemote
    ? 'Só neste computador'
    : !upstream
      ? 'Esta branch ainda não foi enviada'
      : ahead + behind === 0
        ? 'Em dia com o servidor'
        : [
            ahead > 0 && `${count(ahead, 'commit', 'commits')} para enviar`,
            behind > 0 && `${count(behind, 'commit', 'commits')} para baixar`
          ]
            .filter(Boolean)
            .join(' e ')

  return (
    <>
      <div className="toolbar git-bar">
        <Icon name="branch" />
        <strong>{branch ?? 'Commit antigo, fora de uma branch'}</strong>
        <span className="hint">{state}</span>
        <span className="toolbar end">
          {status.hasRemote ? (
            <>
              {running && (
                <button
                  className="text-button"
                  onClick={() => void window.devforge.requests.cancel(running.id)}
                >
                  Cancelar
                </button>
              )}
              <button
                className="button small"
                disabled={!!running}
                title="Confere o que há de novo no servidor, sem mudar seus arquivos"
                onClick={() => void sync('fetch')}
              >
                {running?.action === 'fetch' ? 'Conferindo…' : 'Conferir'}
              </button>
              <button
                className="button small"
                disabled={!!running || !upstream}
                title="Traz os commits do servidor para a sua pasta"
                onClick={() => void sync('pull')}
              >
                {running?.action === 'pull' ? 'Baixando…' : 'Baixar'}
              </button>
              <button
                className="button small primary"
                disabled={
                  !!running || !branch || !status.hasCommits || (upstream !== null && ahead === 0)
                }
                title="Manda os seus commits para o servidor"
                onClick={() => void sync('push')}
              >
                {running?.action === 'push' ? 'Enviando…' : 'Enviar'}
              </button>
            </>
          ) : (
            <form className="toolbar" onSubmit={addRemote}>
              <input
                aria-label="Endereço do repositório no servidor"
                placeholder="https://github.com/voce/projeto.git"
                spellCheck={false}
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
              <button className="button small" disabled={action.busy || url.trim() === ''}>
                Ligar ao servidor
              </button>
            </form>
          )}
        </span>
      </div>
      <ErrorBox>{action.error}</ErrorBox>
    </>
  )
}

export function GitModule({ projectId }: { projectId: string }): React.JSX.Element {
  const loadStatus = useCallback(() => window.devforge.git.status(projectId), [projectId])
  const loadForge = useCallback(() => window.devforge.forge.repository(projectId), [projectId])
  const { data: status, error, loading, reload } = useRemote(loadStatus, REFRESH_MS)
  const forge = useRemote(loadForge)
  const [tab, setTab] = useState<Tab>('changes')
  const action = useAction()

  if (!status) {
    if (error) return <ErrorBox>{error}</ErrorBox>
    if (loading) return <p className="hint">Lendo o repositório…</p>
    return (
      <div className="empty">
        <h2>Esta pasta ainda não usa Git</h2>
        <p>O Git guarda cada versão dos seus arquivos, para você comparar e voltar atrás.</p>
        <ErrorBox>{action.error}</ErrorBox>
        <button
          className="button accent"
          disabled={action.busy}
          onClick={async () => {
            if (await action.run(window.devforge.git.init(projectId))) await reload()
          }}
        >
          Começar a usar
        </button>
      </div>
    )
  }

  const changed = async (): Promise<void> => {
    await Promise.all([reload(), forge.reload()])
  }
  const provider = FORGES.find((item) => item.id === forge.data?.provider)?.label
  const tabs: { id: Tab; label: string }[] = [
    {
      id: 'changes',
      label: status.files.length > 0 ? `Alterações (${status.files.length})` : 'Alterações'
    },
    { id: 'branches', label: 'Branches' },
    { id: 'history', label: 'Histórico' },
    ...(forge.data ? [{ id: 'forge' as const, label: provider ?? forge.data.host }] : [])
  ]
  const active = tab === 'forge' && !forge.data ? 'changes' : tab
  return (
    <>
      <SyncBar projectId={projectId} status={status} onChanged={changed} />
      <ErrorBox>{error ?? forge.error}</ErrorBox>
      <Tabs label="Git" tabs={tabs} active={active} onSelect={setTab} />
      {active === 'changes' && (
        <Changes projectId={projectId} status={status} onChanged={changed} />
      )}
      {active === 'branches' && <Branches projectId={projectId} onChanged={changed} />}
      {active === 'history' && <History projectId={projectId} />}
      {active === 'forge' && forge.data && (
        <ForgePanel
          projectId={projectId}
          repository={forge.data}
          status={status}
          onAccount={forge.reload}
          onChanged={changed}
        />
      )}
    </>
  )
}
