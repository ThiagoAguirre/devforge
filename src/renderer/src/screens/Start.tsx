import type { HomeSection } from './HomeScreen'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Connection } from '@shared/connections'
import type { Project } from '@shared/types'
import { ConnectionForm } from '../components/ConnectionForm'
import { Icon } from '../components/Icon'
import { ErrorBox } from '../components/ui'
import { describe, iconOf, kindLabelOf } from '../lib/connections'
import { useAction, useRemote } from '../lib/remote'

interface StartProps {
  onConnection: (id: string) => void
  onProject: (id: string) => void
  onDocker: () => void
  onTool: (section: HomeSection) => void
}

/** Conexões de um lado, projetos do outro. */
export function Start({ onConnection, onProject, onDocker, onTool }: StartProps): React.JSX.Element {
  const connections = useRemote(useCallback(() => window.devforge.connections.list(), []))
  const projects = useRemote(useCallback(() => window.devforge.projects.list(), []))
  const [editing, setEditing] = useState<Connection | 'new' | null>(null)
  const action = useAction()

  const projectName = (id: string | null): string | undefined =>
    projects.data?.find((project) => project.id === id)?.name

  const addProject = async (): Promise<void> => {
    const result = await action.run(window.devforge.projects.openFolder())
    if (result?.value) onProject(result.value.id)
  }

  const forget = async (project: Project): Promise<void> => {
    const own = connections.data?.filter((item) => item.projectId === project.id).length ?? 0
    // Só pergunta quando há algo a perder: os arquivos do projeto nunca são apagados
    if (
      own > 0 &&
      !window.confirm(
        `Tirar "${project.name}" da lista também apaga as conexões salvas nele (${own}). Os arquivos da pasta ficam. Continuar?`
      )
    ) {
      return
    }
    await action.run(window.devforge.projects.forget(project.id))
    await Promise.all([projects.reload(), connections.reload()])
  }

  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing) return
    const focusSearch = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInput.current?.select()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [editing])

  const query = search.trim().toLowerCase()
  const visibleProjects = projects.data?.filter(({ name, path }) =>
    `${name} ${path}`.toLowerCase().includes(query)
  )
  const visibleConnections = connections.data
    ?.map((connection) => ({
      connection,
      details: [kindLabelOf(connection), describe(connection), projectName(connection.projectId)]
        .filter(Boolean)
        .join(' · ')
    }))
    .filter(({ connection, details }) =>
      `${connection.name} ${details}`.toLowerCase().includes(query)
    )

  return (
    <main className="home">
      <header className="home-title">
        <div><h1>Aplicativos</h1><p className="home-subtitle">Suas ferramentas de desenvolvimento em um só lugar.</p></div>
        <label className="home-search">
          <Icon name="search" size={17} />
          <input
            ref={searchInput}
            type="search"
            aria-label="Buscar projetos e conexões"
            placeholder="Buscar projetos e conexões"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {!search && <kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>}
        </label>
      </header>
      <ErrorBox>{action.error ?? connections.error ?? projects.error}</ErrorBox>
      <div className="home-app-grid">
        {([
          ['docker','docker','Docker','Containers, imagens, volumes e redes.'],
          ['database','database','Bancos de dados','Conecte e consulte seus bancos.'],
          ['redis','redis','Redis','Explore chaves e valores do cache.'],
          ['kafka','kafka','Kafka','Explore tópicos e mensagens.'],
          ['aws','cloud','AWS','Conecte um perfil da nuvem.'],
          ['architecture','architecture','Arquiteturas','Modele e documente sistemas.']
        ] as const).map(([id, icon, title, desc]) => (
          <button key={id} className="home-app-card" onClick={() => {
            if (id === 'database' || id === 'aws' || id === 'kafka') setEditing('new')
            else if (id === 'docker') onDocker()
            else onTool(id)
          }}>
            <span className="app-card-icon"><Icon name={icon} size={26}/></span>
            <span><strong>{title}</strong><small>{desc}</small></span>
          </button>
        ))}
      </div>
      <button className="button home-add" onClick={addProject} disabled={action.busy}><Icon name="folder" size={17}/> Abrir pasta</button>
      <section className="home-section" aria-label="Conexões">
        <h2>
          Conexões <span>{visibleConnections?.length}</span>
        </h2>
        {visibleConnections?.length === 0 && (
          <p className="hint">
            {query
              ? 'Nenhuma conexão encontrada.'
              : 'Use “Nova conexão” para salvar seu primeiro acesso.'}
          </p>
        )}
        <ul className="recent">
          {visibleConnections?.map(({ connection, details }) => (
            <li key={connection.id}>
              <button
                className="recent-open"
                onClick={() => onConnection(connection.id)}
                title={connection.name + ' · ' + details}
              >
                <Icon name={iconOf(connection)} />
                <span>
                  <strong>{connection.name}</strong>
                  <span className="path">{details}</span>
                </span>
              </button>
              <button
                className="icon-button"
                aria-label={`Editar ${connection.name}`}
                title="Editar"
                onClick={() => setEditing(connection)}
              >
                <Icon name="edit" size={16} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="home-section" aria-label="Projetos">
        <h2>
          Projetos <span>{visibleProjects?.length}</span>
        </h2>
        {visibleProjects?.length === 0 && (
          <p className="hint">
            {query
              ? 'Nenhum projeto encontrado.'
              : 'Abra uma pasta para acessar o projeto por aqui.'}
          </p>
        )}
        <ul className="recent">
          {visibleProjects?.map((project) => (
            <li key={project.id}>
              <button
                className="recent-open"
                title={project.path}
                onClick={() => onProject(project.id)}
              >
                <Icon name="folder" />
                <span>
                  <strong>{project.name}</strong>
                  <span className="path folder-path">{project.path}</span>
                </span>
              </button>
              <button
                className="icon-button"
                aria-label={`Tirar ${project.name} da lista`}
                title="Tirar da lista (não apaga os arquivos)"
                onClick={() => forget(project)}
              >
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      {editing && (
        <ConnectionForm
          projectId={editing === 'new' ? null : editing.projectId}
          connection={editing === 'new' ? null : editing}
          onSaved={(connection) => {
            // Conexão nova abre direto; depois de editar, continua na lista
            if (editing === 'new') return onConnection(connection.id)
            setEditing(null)
            void connections.reload()
          }}
          onRemoved={() => {
            setEditing(null)
            void connections.reload()
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  )
}
