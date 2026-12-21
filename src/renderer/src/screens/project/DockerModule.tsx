import { matches } from '../../lib/search'
import { LOCAL } from '@shared/workspace'
import { useCallback, useState } from 'react'
import type { Container, ContainerAction } from '@shared/docker'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'

type Tab = 'containers' | 'images' | 'volumes'

export function DockerModule({ projectId }: { projectId: string }): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('containers')
  return (
    <>
      <Tabs<Tab>
        label="Docker"
        active={tab}
        onSelect={setTab}
        tabs={[
          { id: 'containers', label: 'Containers' },
          { id: 'images', label: 'Imagens' },
          { id: 'volumes', label: 'Volumes' }
        ]}
      />
      {tab === 'containers' ? (
        <Containers projectId={projectId} />
      ) : (
        <Inventory key={tab} tab={tab} />
      )}
    </>
  )
}

function Containers({ projectId }: { projectId: string }): React.JSX.Element {
  const load = useCallback(() => window.devforge.docker.containers(projectId), [projectId])
  const { data, error, reload } = useRemote(load, 4000)
  const [showAll, setShowAll] = useState(false)
  const [logsOf, setLogsOf] = useState<string | null>(null)
  const action = useAction()

  const act = async (container: Container, name: ContainerAction): Promise<void> => {
    await action.run(window.devforge.docker.act(container.id, name))
    await reload()
  }

  const [needle, setNeedle] = useState('')
  if (!data) return error ? <ErrorBox>{error}</ErrorBox> : <p className="hint">Carregando…</p>
  const own = data.filter((container) => container.inProject)
  const others = data.length - own.length
  const visible = (showAll || projectId === LOCAL ? data : own).filter((container) =>
    [container.name, container.image, container.ports, container.status]
      .join(' ')
      .toLowerCase()
      .includes(needle.trim().toLowerCase())
  )
  const selected = data.find((container) => container.id === logsOf)

  return (
    <>
      <ErrorBox>{action.error ?? error}</ErrorBox>
      <input
        type="search"
        className="tool-filter"
        aria-label="Buscar containers"
        placeholder="Nome, imagem, porta ou estado"
        value={needle}
        onChange={(e) => setNeedle(e.target.value)}
      />
      {projectId !== LOCAL && others > 0 && (
        <label className="check">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(event) => setShowAll(event.target.checked)}
          />
          Mostrar também os {others} de outros projetos
        </label>
      )}
      {visible.length === 0 ? (
        needle || projectId === LOCAL ? (
          <Empty title="Nenhum container encontrado" />
        ) : (
          <Empty title="Nenhum container deste projeto">
            Use &ldquo;Subir ambiente&rdquo; na visão geral para criar os do Docker Compose.
          </Empty>
        )
      ) : (
        <ul className="list">
          {visible.map((container) => (
            <li key={container.id}>
              <span className={`dot ${container.running ? 'running' : 'stopped'}`} />
              <div className="grow">
                <strong>{container.name}</strong>
                <span className="path">
                  {[container.image, container.status, container.ports].filter(Boolean).join(' · ')}
                </span>
              </div>
              <button className="button small" onClick={() => setLogsOf(container.id)}>
                Logs
              </button>
              {container.running && (
                <button
                  className="button small"
                  disabled={action.busy}
                  onClick={() => act(container, 'restart')}
                >
                  Reiniciar
                </button>
              )}
              <button
                className="button small"
                disabled={action.busy}
                onClick={() => act(container, container.running ? 'stop' : 'start')}
              >
                {container.running ? 'Parar' : 'Iniciar'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && <Logs key={selected.id} container={selected} onClose={() => setLogsOf(null)} />}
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

function Inventory({ tab }: { tab: 'images' | 'volumes' }): React.JSX.Element {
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
          name: image.name,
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
          </li>
        ))}
      </ul>
    </>
  )
}
