import { useCallback, useRef, useState } from 'react'
import { DATABASES, type Project } from '@shared/types'
import { Icon } from '../components/Icon'
import { ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'
import type { Destination } from './ProjectScreen'

interface HomeProps {
  onNew: () => void
  onOpen: (project: Project, destination?: Destination) => void
}

const shortcuts = [
  ['terminal', 'terminal', 'Terminal'],
  ['redis', 'redis', 'Redis'],
  ['docker', 'docker', 'Docker'],
  ['architecture', 'architecture', 'Arquitetura'],
  ['kafka', 'kafka', 'Kafka'],
  ['aws', 'cloud', 'AWS']
] as const

function ProjectDetails({
  project,
  onOpen,
  onForget
}: Pick<HomeProps, 'onOpen'> & { project: Project; onForget: () => void }): React.JSX.Element {
  const { id, name, path } = project
  const connections = useRemote(useCallback(() => window.devforge.database.list(id), [id]))
  const dialog = useRef<HTMLDialogElement>(null)

  return (
    <section className="project-details" aria-label="Projeto selecionado">
      <header>
        <div className="eyebrow">Projeto selecionado</div>
        <h2>{name}</h2>
        <p className="path">{path}</p>
        <button className="button primary" onClick={() => onOpen(project)}>
          Abrir projeto <Icon name="arrow" size={17} />
        </button>
      </header>
      <div className="launch-tools">
        <h3>Acesso rápido</h3>
        <div className="launch-links">
          {shortcuts.map(([module, icon, label]) => (
            <button key={module} onClick={() => onOpen(project, { module })}>
              <Icon name={icon} size={17} /> {label}
            </button>
          ))}
        </div>
        <div className="db-heading">
          <h3>Bancos de dados</h3>
          <button onClick={() => onOpen(project, { module: 'database' })}>
            Gerenciar <Icon name="arrow" size={15} />
          </button>
        </div>
        {connections.loading && <p role="status">Carregando conexões…</p>}
        <ErrorBox>{connections.error}</ErrorBox>
        {connections.data?.length === 0 && (
          <p className="hint">Nenhuma conexão salva. Abra “Gerenciar” para conectar um banco.</p>
        )}
        {connections.data?.map((db) => (
          <button
            className="db-link"
            key={db.id}
            onClick={() => onOpen(project, { module: 'database', connectionId: db.id })}
          >
            <Icon name="database" size={18} />
            <span>
              <strong>{db.name}</strong>
              <small>
                {DATABASES.find((item) => item.id === db.kind)?.label} · {db.host}:{db.port}/
                {db.database}
              </small>
            </span>
            {db.readOnly && <small>Somente leitura</small>}
            <Icon name="arrow" size={16} />
          </button>
        ))}
        <button className="forget-project" onClick={() => dialog.current?.showModal()}>
          Remover da lista
        </button>
      </div>
      <dialog className="forget-dialog" ref={dialog} aria-labelledby="forget-title">
        <h2 id="forget-title">Remover {name} do DevForge?</h2>
        <p className="path">{path}</p>
        <p>
          As conexões e configurações salvas para este projeto serão removidas. Os arquivos da pasta
          serão mantidos.
        </p>
        <div className="row">
          <button className="button" onClick={() => dialog.current?.close()}>
            Cancelar
          </button>
          <button
            className="button primary"
            onClick={() => {
              dialog.current?.close()
              onForget()
            }}
          >
            Remover projeto
          </button>
        </div>
      </dialog>
    </section>
  )
}

const listProjects = (): ReturnType<typeof window.devforge.projects.list> =>
  window.devforge.projects.list()

export function Home({ onNew, onOpen }: HomeProps): React.JSX.Element {
  const { data, loading, error, reload } = useRemote(listProjects)
  const action = useAction()
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string>()
  const search = query.trim().toLowerCase()
  const matches = (data ?? []).filter(({ name, path }) =>
    [name, path].some((value) => value.toLowerCase().includes(search))
  )
  const selected = matches.find((item) => item.id === selectedId) ?? matches[0]

  const openFolder = async (): Promise<void> => {
    const result = await action.run(window.devforge.projects.openFolder())
    if (result?.value) onOpen(result.value)
  }

  const forget = async (project: Project): Promise<void> => {
    const result = await action.run(window.devforge.projects.forget(project.id))
    if (result) {
      setSelectedId(undefined)
      setQuery('')
      await reload()
    }
  }

  return (
    <div className="launch">
      <div className="launch-body">
        <header className="launch-heading">
          <h1>Projetos</h1>
          <div className="row">
            <button className="button" onClick={onNew} disabled={action.busy}>
              <Icon name="plus" size={17} /> Novo projeto
            </button>
            <button
              className={data?.length ? 'button' : 'button primary'}
              onClick={openFolder}
              disabled={action.busy}
            >
              <Icon name="folder" size={18} /> Abrir pasta
            </button>
          </div>
        </header>
        <ErrorBox>{action.error ?? error}</ErrorBox>
        {error && (
          <button className="button" onClick={() => void reload()}>
            Tentar novamente
          </button>
        )}
        {loading && <p role="status">Carregando projetos…</p>}
        {data?.length === 0 && (
          <section className="launch-empty">
            <Icon name="folder" size={36} />
            <h2>Abra seu primeiro projeto</h2>
            <p>
              Use “Abrir pasta” para trabalhar com código existente ou “Novo projeto” para começar
              do zero.
            </p>
            <p>Para usar uma ferramenta sem projeto, escolha uma opção no menu lateral.</p>
          </section>
        )}
        {data && data.length > 0 && (
          <div className="launch-grid" inert={action.busy || loading}>
            <section className="project-picker" aria-label="Projetos recentes">
              <label className="project-search">
                <Icon name="search" size={18} />
                <input
                  type="search"
                  aria-label="Buscar por nome ou pasta"
                  placeholder="Buscar por nome ou pasta"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && selected && !event.nativeEvent.isComposing)
                      onOpen(selected)
                  }}
                />
              </label>
              <h3>
                {search ? 'Resultados' : 'Recentes'} · {matches.length}
              </h3>
              {matches.map((project) => (
                <button
                  key={project.id}
                  className="project-option"
                  aria-pressed={project.id === selected?.id}
                  onClick={() => setSelectedId(project.id)}
                >
                  <Icon name="folder" />
                  <span>
                    <strong>{project.name}</strong>
                    <small title={project.path}>{project.path}</small>
                  </span>
                  <Icon name="arrow" size={16} />
                </button>
              ))}
            </section>
            {selected ? (
              <ProjectDetails
                key={selected.id}
                project={selected}
                onOpen={onOpen}
                onForget={() => void forget(selected)}
              />
            ) : (
              <section className="launch-empty">
                <h2>Nenhum projeto encontrado</h2>
                <button className="button" onClick={() => setQuery('')}>
                  Limpar busca
                </button>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
