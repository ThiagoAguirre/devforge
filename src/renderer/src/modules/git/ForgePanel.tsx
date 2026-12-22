import { useCallback, useState, type FormEvent } from 'react'
import {
  FORGES,
  type CheckState,
  type ForgeOverview,
  type ForgePull,
  type ForgeRepository
} from '@shared/forge'
import type { GitStatus } from '@shared/git'
import { Modal } from '../../components/Modal'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { relativeDate } from '../../lib/dates'
import { useAction, useRemote } from '../../lib/remote'
import { ConnectForge } from './ConnectForge'

const REFRESH_MS = 60_000

const CHECK: Record<CheckState, string> = {
  success: 'Aprovado',
  failure: 'Com falha',
  pending: 'Rodando',
  none: 'Sem verificações',
  unknown: 'Sem acesso às verificações'
}

const Check = ({ state }: { state: CheckState }): React.JSX.Element => (
  <span className={`check-state is-${state}`}>{CHECK[state]}</span>
)

const Site = ({ url, children }: { url: string; children: string }): React.JSX.Element => (
  <a className="button small" href={url} target="_blank" rel="noreferrer">
    {children}
  </a>
)

function PullDetails({
  projectId,
  pull,
  onClose
}: {
  projectId: string
  pull: ForgePull
  onClose: () => void
}): React.JSX.Element {
  const load = useCallback(
    () => window.devforge.forge.pull(projectId, pull.number),
    [projectId, pull.number]
  )
  const { data, error } = useRemote(load, 20_000)
  return (
    <Modal title={`${pull.title} #${pull.number}`} className="forge-pull" onClose={onClose}>
      <p className="hint">
        {pull.author} quer juntar <code>{pull.branch}</code> em <code>{pull.base}</code>
      </p>
      <ErrorBox>{error}</ErrorBox>
      {data && (
        <>
          <pre className="forge-body">{data.body.trim() || 'Sem descrição.'}</pre>
          <h3>Verificações</h3>
          {data.checks.length === 0 ? (
            <p className="hint">Nenhuma verificação roda neste repositório.</p>
          ) : (
            <ul className="forge-checks">
              {data.checks.map((check, i) => (
                <li key={i}>
                  {check.url?.startsWith('https://') ? (
                    <a href={check.url} target="_blank" rel="noreferrer">
                      {check.name}
                    </a>
                  ) : (
                    check.name
                  )}
                  <Check state={check.state} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="toolbar">
        <Site url={pull.url}>Abrir no site</Site>
      </div>
    </Modal>
  )
}

function NewPull(props: {
  projectId: string
  name: string
  branch: string
  defaultBranch: string
  /** Ainda há commits só neste computador */
  unsent: boolean
  onClose: () => void
  onCreated: () => Promise<void>
}): React.JSX.Element {
  const { projectId, name, branch, unsent, onClose, onCreated } = props
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [base, setBase] = useState(props.defaultBranch)
  const [draft, setDraft] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const action = useAction()

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    // O servidor só conhece o que já foi enviado
    if (unsent) {
      const sent = window.devforge.git.sync(projectId, 'push', crypto.randomUUID())
      if (!(await action.run(sent))) return
    }
    const input = { title, body, branch, base, draft }
    const result = await action.run(window.devforge.forge.create(projectId, input))
    if (result) setUrl(result.value)
    await onCreated()
  }

  return (
    <Modal title={`Abrir ${name}`} onClose={onClose}>
      {url ? (
        <>
          <p>Pronto. As outras pessoas do repositório já podem ver.</p>
          <div className="toolbar">
            <Site url={url}>Abrir no site</Site>
            <button className="button small" onClick={onClose}>
              Fechar
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          <p className="hint">
            Junta <code>{branch}</code> em outra branch.
            {unsent && ' Os commits que faltam serão enviados antes.'}
          </p>
          <label className="field">
            Título
            <input
              required
              autoFocus
              maxLength={250}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="field">
            Descrição
            <textarea rows={6} value={body} onChange={(event) => setBody(event.target.value)} />
          </label>
          <label className="field">
            Branch de destino
            <input
              required
              spellCheck={false}
              value={base}
              onChange={(event) => setBase(event.target.value)}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={draft}
              onChange={(event) => setDraft(event.target.checked)}
            />
            Rascunho, ainda não está pronto para revisão
          </label>
          <ErrorBox>{action.error}</ErrorBox>
          <div className="toolbar">
            <button className="button primary" disabled={action.busy || title.trim() === ''}>
              {action.busy ? 'Enviando…' : 'Abrir'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}

type View = 'pulls' | 'issues'

function Lists({
  overview,
  labels,
  onOpen
}: {
  overview: ForgeOverview
  labels: { pulls: string; pull: string }
  onOpen: (pull: ForgePull) => void
}): React.JSX.Element {
  const [view, setView] = useState<View>('pulls')
  const { pulls, issues } = overview
  return (
    <>
      <Tabs
        label="Listas"
        active={view}
        onSelect={setView}
        tabs={[
          { id: 'pulls', label: `${labels.pulls} (${pulls.length})` },
          { id: 'issues', label: `Issues (${issues.length})` }
        ]}
      />
      {view === 'pulls' &&
        (pulls.length === 0 ? (
          <Empty title="Nada aberto">Os pedidos de junção abertos aparecem aqui.</Empty>
        ) : (
          <ul className="git-rows">
            {pulls.map((pull) => (
              <li key={pull.number}>
                <div>
                  <strong>{pull.title}</strong>
                  {pull.draft && <span className="tag">Rascunho</span>}
                  <small>
                    #{pull.number} · {pull.author} · {pull.branch} → {pull.base} ·{' '}
                    {relativeDate(pull.updatedAt)}
                  </small>
                </div>
                <Check state={pull.state} />
                <button className="button small" onClick={() => onOpen(pull)}>
                  Ver
                </button>
              </li>
            ))}
          </ul>
        ))}
      {view === 'issues' &&
        (issues.length === 0 ? (
          <Empty title="Nenhuma issue aberta" />
        ) : (
          <ul className="git-rows">
            {issues.map((issue) => (
              <li key={issue.number}>
                <div>
                  <strong>{issue.title}</strong>
                  {issue.labels.slice(0, 4).map((label) => (
                    <span key={label} className="tag">
                      {label}
                    </span>
                  ))}
                  <small>
                    #{issue.number} · {issue.author} · {relativeDate(issue.updatedAt)}
                  </small>
                </div>
                <Site url={issue.url}>Abrir no site</Site>
              </li>
            ))}
          </ul>
        ))}
    </>
  )
}

interface ForgePanelProps {
  projectId: string
  repository: ForgeRepository
  status: GitStatus
  onAccount: () => Promise<void>
  onChanged: () => Promise<void>
}

/** Pedidos de junção e issues do GitHub ou do GitLab. */
export function ForgePanel(props: ForgePanelProps): React.JSX.Element {
  const { projectId, repository, status, onAccount, onChanged } = props
  if (!repository.account || !repository.provider) {
    return (
      <ConnectForge host={repository.host} provider={repository.provider} onConnected={onAccount} />
    )
  }
  return (
    <Connected
      projectId={projectId}
      repository={repository}
      status={status}
      onAccount={onAccount}
      onChanged={onChanged}
    />
  )
}

function Connected(props: ForgePanelProps): React.JSX.Element {
  const { projectId, repository, status, onAccount, onChanged } = props
  const { host, path, account, provider } = repository
  const labels = FORGES.find((item) => item.id === provider)!
  const load = useCallback(() => window.devforge.forge.overview(projectId), [projectId])
  const { data, error, loading, reload } = useRemote(load, REFRESH_MS)
  const [opened, setOpened] = useState<ForgePull | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const action = useAction()

  const disconnect = async (): Promise<void> => {
    if (!window.confirm(`Desconectar a conta de ${host}? O token salvo será apagado.`)) return
    if (await action.run(window.devforge.forge.disconnect(host))) await onAccount()
  }
  const canCreate = data !== null && status.branch !== null && status.branch !== data.defaultBranch

  return (
    <>
      <div className="toolbar">
        <span>
          <strong>{path}</strong> <span className="hint">como {account!.user}</span>
        </span>
        <span className="toolbar end">
          <button className="text-button" onClick={() => void disconnect()}>
            Desconectar
          </button>
          <button className="button small" disabled={loading} onClick={() => void reload()}>
            Atualizar
          </button>
          {data && <Site url={data.url}>Abrir no site</Site>}
          <button
            className="button small primary"
            disabled={!canCreate}
            title={canCreate ? undefined : 'Troque para a branch que você quer juntar'}
            onClick={() => setCreating(status.branch)}
          >
            Abrir {labels.pull}
          </button>
        </span>
      </div>
      {!account!.saved && (
        <p className="notice">
          Este computador não tem um cofre de senhas: o token vale só até fechar o app.
        </p>
      )}
      <ErrorBox>{action.error ?? error}</ErrorBox>
      {!data && !error && <p className="hint">Consultando {host}…</p>}
      {data && <Lists overview={data} labels={labels} onOpen={setOpened} />}
      {opened && (
        <PullDetails projectId={projectId} pull={opened} onClose={() => setOpened(null)} />
      )}
      {creating && data && (
        <NewPull
          projectId={projectId}
          name={labels.pull}
          branch={creating}
          defaultBranch={data.defaultBranch}
          unsent={status.upstream === null || status.ahead > 0}
          onClose={() => setCreating(null)}
          onCreated={async () => {
            await Promise.all([reload(), onChanged()])
          }}
        />
      )}
    </>
  )
}
