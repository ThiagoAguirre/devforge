import { matches } from '../../lib/search'
import { LOCAL } from '@shared/workspace'
import { useCallback, useState } from 'react'
import type { Container, ContainerAction, Operation, Report } from '@shared/docker'
import { Empty, ErrorBox } from '../../components/ui'
import { Icon } from '../../components/Icon'
import { useAction, useRemote } from '../../lib/remote'
import { NetworksModule } from './NetworksModule'

const sections = [
  ['Containers', 'docker'],
  ['Imagens', 'redis'],
  ['Volumes', 'database'],
  ['Redes', 'network'],
  ['Logs', 'terminal'],
  ['Builds', 'architecture'],
  ['Kubernetes', 'cloud'],
  ['Models', 'pulse'],
  ['MCP Toolkit', 'kafka'],
  ['Disco', 'folder']
] as const
type Section = (typeof sections)[number][0]
const views: Partial<Record<Section, [Report, string][]>> = {
  Builds: [
    ['builds', 'Histórico'],
    ['builders', 'Builders']
  ],
  Kubernetes: [
    ['pods', 'Pods'],
    ['services', 'Serviços'],
    ['deployments', 'Deployments']
  ],
  Models: [
    ['models', 'Instalados'],
    ['loaded', 'Em execução']
  ],
  'MCP Toolkit': [
    ['profiles', 'Perfis'],
    ['catalogs', 'Catálogos']
  ],
  Disco: [['disk', 'Uso de disco']]
}
const api = window.devforge.docker
export function DockerModule({ projectId }: { projectId: string }): React.JSX.Element {
  const [tab, setTab] = useState<Section>('Containers')
  const [logs, setLogs] = useState('')
  const [image, setImage] = useState('')
  const [revision, setRevision] = useState(0)
  const [message, setMessage] = useState('')
  const action = useAction()
  const go = (next: Section): void => {
    setTab(next)
    setImage('')
    setMessage('')
    action.clear()
  }
  const execute = async (op: Operation): Promise<void> => {
    if (
      op.type.startsWith('remove') &&
      !confirm('Remover ' + op.value + '? Os dados desse recurso serão perdidos.')
    )
      return
    setMessage('')
    const done = await action.run(api.execute(op))
    if (done) {
      setRevision((n) => n + 1)
      if (op.type === 'run') go('Containers')
      setMessage(done.value)
    }
  }
  const commands = { execute, busy: action.busy }
  const options = views[tab]
  return (
    <div className="engine">
      <nav aria-label="Docker">
        {sections.map(([name, icon]) => (
          <button key={name} aria-pressed={tab === name} onClick={() => go(name)}>
            <Icon name={icon} size={17} />
            {name}
          </button>
        ))}
      </nav>
      <section className="engine-body">
        <div className="toolbar">
          <h2 className="grow">{tab}</h2>
          {tab === 'Containers' && (
            <button className="button small primary" onClick={() => setImage(' ')}>
              Executar imagem
            </button>
          )}
        </div>
        <ErrorBox>{action.error}</ErrorBox>
        {action.busy ? (
          <p role="status">Executando operação…</p>
        ) : (
          message && (
            <p className="path" role="status">
              {message}
            </p>
          )
        )}
        {image && (
          <Command {...commands} type="run" initial={image.trim()} cancel={() => setImage('')} />
        )}
        {tab === 'Imagens' && <Command {...commands} type="pull" />}
        {tab === 'Volumes' && <Command {...commands} type="volume" />}
        {tab === 'Redes' && <Command {...commands} type="network" />}
        {tab === 'Builds' && <Command {...commands} type="build" />}
        {tab === 'Models' && <Command {...commands} type="model" />}
        {tab === 'Containers' && (
          <Containers
            key={revision}
            projectId={projectId}
            showLogs={(id) => {
              setLogs(id)
              go('Logs')
            }}
          />
        )}
        {tab === 'Logs' && (
          <LogPicker
            projectId={projectId}
            id={logs}
            select={setLogs}
            close={() => go('Containers')}
          />
        )}
        {tab === 'Redes' && (
          <NetworksModule
            key={revision}
            projectId={projectId}
            remove={(value) => void execute({ type: 'removeNetwork', value })}
          />
        )}
        {(tab === 'Imagens' || tab === 'Volumes') && (
          <Inventory
            key={tab + revision}
            tab={tab === 'Imagens' ? 'images' : 'volumes'}
            {...commands}
            launch={(value) => {
              go('Containers')
              setImage(value)
            }}
          />
        )}
        {options && <Reports key={tab + revision} options={options} />}
      </section>
    </div>
  )
}
type Commands = { execute: (o: Operation) => Promise<void>; busy: boolean }
const labels = {
  run: ['Imagem, ex. nginx:alpine', 'Executar'],
  pull: ['Imagem e tag', 'Baixar imagem'],
  volume: ['Nome do volume', 'Criar volume'],
  network: ['Nome da rede', 'Criar rede'],
  build: ['Nome da imagem e tag', 'Escolher pasta e construir'],
  model: ['Modelo, ex. ai/smollm2', 'Baixar modelo']
}
function Command({
  type,
  initial,
  cancel,
  execute,
  busy
}: Commands & {
  type: keyof typeof labels
  initial?: string
  cancel?: () => void
}): React.JSX.Element {
  const [placeholder, title] = labels[type]
  return (
    <form
      className="toolbar"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const value = String(data.get('value')).trim()
        if (!value) return
        void execute(
          type === 'run'
            ? {
                type,
                value,
                name: String(data.get('name')).trim() || undefined,
                host: Number(data.get('host')) || undefined,
                port: Number(data.get('port')) || undefined
              }
            : { type, value }
        )
      }}
    >
      <input
        className="grow"
        aria-label={placeholder}
        placeholder={placeholder}
        name="value"
        required
        defaultValue={initial}
      />
      {type === 'run' && (
        <>
          <input name="name" placeholder="Nome opcional" aria-label="Nome opcional" />
          {['host', 'port'].map((name, i) => (
            <input
              key={name}
              type="number"
              name={name}
              min="1"
              max="65535"
              placeholder={i ? 'Porta interna' : 'Porta local'}
              aria-label={i ? 'Porta interna' : 'Porta local'}
            />
          ))}
        </>
      )}
      <button className="button small" disabled={busy}>
        {title}
      </button>
      {cancel && (
        <button type="button" onClick={cancel}>
          Cancelar
        </button>
      )}
    </form>
  )
}
function Reports({ options }: { options: [Report, string][] }): React.JSX.Element {
  const [key, setKey] = useState(options[0][0])
  const [filter, setFilter] = useState('')
  return (
    <>
      <div className="scope-tabs">
        {options.map(([id, label]) => (
          <button
            key={id}
            aria-pressed={id === key}
            onClick={() => {
              setKey(id)
              setFilter('')
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <ReportView key={key} id={key} filter={filter} change={setFilter} />
    </>
  )
}
function ReportView({
  id,
  filter,
  change
}: {
  id: Report
  filter: string
  change: (v: string) => void
}): React.JSX.Element {
  const { data, error, loading, reload } = useRemote(useCallback(() => api.report(id), [id]))
  return (
    <>
      <div className="toolbar">
        <input
          type="search"
          className="grow"
          placeholder="Filtrar linhas"
          value={filter}
          onChange={(e) => change(e.target.value)}
        />
        <button className="button small" disabled={loading} onClick={reload}>
          Atualizar
        </button>
      </div>
      {error ? (
        <ErrorBox>{error}</ErrorBox>
      ) : (
        <pre className="report">
          {data
            ?.trim()
            .split('\n')
            .filter((line) => matches(filter, line))
            .join('\n') || (loading ? 'Consultando…' : 'Nenhum resultado.')}
        </pre>
      )}
    </>
  )
}
function LogPicker({
  projectId,
  id,
  select,
  close
}: {
  projectId: string
  id: string
  select: (id: string) => void
  close: () => void
}): React.JSX.Element {
  const { data, error } = useRemote(
    useCallback(() => api.containers(projectId), [projectId]),
    5000
  )
  const current = data?.find((c) => c.id === id) ?? data?.[0]
  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      {current ? (
        <>
          <div className="toolbar">
            <select
              aria-label="Container"
              value={current.id}
              onChange={(e) => select(e.target.value)}
            >
              {data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="hint">Últimas 500 linhas</span>
          </div>
          <Logs key={current.id} container={current} onClose={close} />
        </>
      ) : (
        data && <Empty title="Nenhum container" />
      )}
    </>
  )
}
function Containers({
  projectId,
  showLogs
}: {
  projectId: string
  showLogs: (id: string) => void
}): React.JSX.Element {
  const { data, error, reload, loading } = useRemote(
    useCallback(() => api.containers(projectId), [projectId]),
    4500
  )
  const stats = useRemote(
    useCallback(() => api.usage(), []),
    4500
  )
  const [filter, setFilter] = useState('')
  const [state, setState] = useState('Todos')
  const [sort, setSort] = useState('Compose')
  const action = useAction()
  const act = async (c: Container, name: ContainerAction): Promise<void> => {
    if (
      name === 'rm' &&
      !confirm('Remover ' + c.name + ' e descartar os dados internos do container?')
    )
      return
    await action.run(api.act(c.id, name))
    await Promise.all([reload(), stats.reload()])
  }
  const rows = data ?? []
  const running = rows.filter((c) => c.running)
  const usage = new Map((stats.error ? [] : (stats.data ?? [])).map((m) => [m.name, m]))
  const cpu = (c: Container): number => usage.get(c.name)?.cpu ?? 0
  const mem = (c: Container): number => usage.get(c.name)?.bytes ?? 0
  const visible = rows
    .filter(
      (c) =>
        (state === 'Todos' ||
          (state === 'Rodando' ? c.running : state === 'Projeto' ? c.inProject : !c.running)) &&
        matches(
          filter,
          c.id,
          c.group,
          c.name,
          c.image,
          c.ports,
          c.status,
          c.state,
          c.running ? 'rodando' : 'parado'
        )
    )
    .sort(
      (a, b) =>
        (sort === 'CPU'
          ? cpu(b) - cpu(a)
          : sort === 'Memória'
            ? mem(b) - mem(a)
            : sort === 'Compose'
              ? (a.group ?? '~').localeCompare(b.group ?? '~')
              : 0) || a.name.localeCompare(b.name)
    )
  const measured = running.filter((c) => usage.has(c.name))
  const metric = measured.length > 0
  return (
    <>
      <div className="readings">
        <span>
          Rodando{' '}
          <b>
            {running.length} / {rows.length}
          </b>
        </span>
        <span>
          CPU <b>{metric ? measured.reduce((v, c) => v + cpu(c), 0).toFixed(2) + '%' : '—'}</b>
        </span>
        <span>
          Memória{' '}
          <b>
            {metric
              ? (measured.reduce((v, c) => v + mem(c), 0) / 1048576).toFixed(1) + ' MiB'
              : '—'}
          </b>
        </span>
      </div>
      <div className="toolbar">
        <input
          className="grow"
          type="search"
          aria-label="Buscar containers"
          placeholder="Nome, imagem, Compose, ID ou porta"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <select aria-label="Estado" value={state} onChange={(e) => setState(e.target.value)}>
          {['Todos', 'Rodando', 'Parados', ...(projectId === LOCAL ? [] : ['Projeto'])].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select aria-label="Ordenar" value={sort} onChange={(e) => setSort(e.target.value)}>
          {['Compose', 'Nome', 'CPU', 'Memória'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <button
          className="button small"
          disabled={loading}
          onClick={() => {
            void reload()
            void stats.reload()
          }}
        >
          Atualizar
        </button>
      </div>
      <ErrorBox>{action.error ?? error ?? stats.error}</ErrorBox>
      {!visible.length && !error && (
        <Empty title={loading ? 'Carregando…' : 'Nenhum container encontrado'} />
      )}
      {visible.map((c, i) => {
        const m = c.running ? usage.get(c.name) : undefined
        const paused = c.state === 'paused'
        const btn = (id: ContainerAction, label: string): React.JSX.Element => (
          <button className="button small" disabled={action.busy} onClick={() => act(c, id)}>
            {label}
          </button>
        )
        return (
          <div key={c.id}>
            {sort === 'Compose' && (i === 0 || visible[i - 1].group !== c.group) && (
              <h3 className="compose-name">{c.group || 'Independentes'}</h3>
            )}
            <div className="engine-row">
              <div>
                <strong>
                  {c.running && <i className="dot running" />}
                  {c.name}
                </strong>
                <small title={c.id}>
                  {c.image} · {c.id.slice(0, 12)}
                </small>
              </div>
              <div>
                {c.running
                  ? 'Rodando'
                  : paused
                    ? 'Pausado'
                    : c.state === 'restarting'
                      ? 'Reiniciando'
                      : 'Parado'}
                <small title={c.status}>{c.ports || c.status}</small>
              </div>
              <div title={m ? 'Rede ↓ ↑ ' + m.net : undefined}>
                {m ? m.cpu.toFixed(2) + '%' : '—'}
                <small>{m?.memory ?? '—'}</small>
              </div>
              <div className="toolbar">
                <button className="text-button" onClick={() => showLogs(c.id)}>
                  Logs
                </button>
                {c.running ? (
                  <>
                    {btn('pause', 'Pausar')}
                    {btn('restart', 'Reiniciar')}
                    {btn('stop', 'Parar')}
                  </>
                ) : paused ? (
                  btn('unpause', 'Retomar')
                ) : (
                  <>
                    {btn('start', 'Iniciar')}
                    {btn('rm', 'Remover')}
                  </>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}
function Logs(props: { container: Container; onClose: () => void }): React.JSX.Element {
  const [filter, setFilter] = useState('')
  const [paused, setPaused] = useState(false)
  const { id, name } = props.container
  const { data, error } = useRemote(
    useCallback(() => window.devforge.docker.logs(id), [id]),
    paused ? undefined : 3000
  )
  return (
    <section className="panel logs" aria-label={`Logs de ${name}`}>
      <div className="panel-title">
        <span>Logs de {name}</span>
        <input
          type="search"
          className="schema-search"
          placeholder="Filtrar logs"
          aria-label="Filtrar logs"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <button className="text-button" onClick={() => setPaused(!paused)}>
          {paused ? 'Retomar' : 'Pausar'}
        </button>
        <button className="text-button end" onClick={props.onClose}>
          Fechar
        </button>
      </div>
      <pre tabIndex={0}>
        {error ??
          (data === null
            ? 'Carregando…'
            : filter
              ? data
                  .split('\n')
                  .filter((line) => matches(filter, line))
                  .join('\n') || 'Nenhuma linha encontrada.'
              : data || 'Este container ainda não escreveu nada.')}
      </pre>
    </section>
  )
}

function Inventory({
  tab,
  busy,
  execute,
  launch
}: Commands & { tab: 'images' | 'volumes'; launch: (name: string) => void }): React.JSX.Element {
  const [q, setQ] = useState('')
  const { data, error, reload } = useRemote(
    useCallback(() => window.devforge.docker.inventory(), [])
  )
  if (error) return <ErrorBox>{error}</ErrorBox>
  if (!data) return <p className="hint">Carregando…</p>
  const rows =
    tab === 'images'
      ? data.images.map((image) => ({
          key: image.id + image.name,
          name: image.name.includes('<none>') ? image.id : image.name,
          detail: `${image.size} · criada ${image.created}`
        }))
      : data.volumes.map((volume) => ({
          key: volume.name,
          name: volume.name,
          detail: volume.driver
        }))
  const visible = rows.filter((row) => matches(q, row.name, row.detail, row.key))
  if (rows.length === 0) {
    return <Empty title={tab === 'images' ? 'Nenhuma imagem' : 'Nenhum volume'} />
  }
  return (
    <>
      <div className="toolbar">
        <input
          className="grow"
          type="search"
          aria-label="Filtrar inventário"
          placeholder="Nome, ID ou descrição"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="button small" onClick={reload}>
          Atualizar
        </button>
      </div>
      {!visible.length && <p className="hint">Nenhum resultado.</p>}
      <ul className="list">
        {visible.map((row) => (
          <li key={row.key}>
            <div className="grow">
              <strong>{row.name}</strong>
              <span className="path">{row.detail}</span>
            </div>
            {tab === 'images' && (
              <button className="button small" onClick={() => launch(row.name)}>
                Executar
              </button>
            )}
            <button
              disabled={busy}
              className="text-button"
              onClick={() =>
                execute({
                  type: tab === 'images' ? 'removeImage' : 'removeVolume',
                  value: row.name
                })
              }
            >
              Remover
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
