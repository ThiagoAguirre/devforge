import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Connection, ConnectionKind } from '@shared/connections'
import type { Project } from '@shared/types'
import { ConnectionForm } from '../components/ConnectionForm'
import { Icon, type IconName } from '../components/Icon'
import { ErrorBox } from '../components/ui'
import { describe, iconOf, kindLabelOf } from '../lib/connections'
import { useAction, useRemote } from '../lib/remote'
import { matches } from '../lib/search'
import { forgetSimulator } from '../modules/architecture/storage'
import { CloneDialog } from './CloneDialog'
import type { HomeSection } from './HomeScreen'

interface StartProps {
  /** Já abre o formulário para uma conexão deste tipo */
  initialKind: ConnectionKind | null
  onConnection: (id: string) => void
  onProject: (id: string) => void
  onTool: (section: HomeSection) => void
}

/** `section` abre uma tela; `connect` abre o formulário já no tipo certo. */
const TOOLS: {
  icon: IconName
  title: string
  detail: string
  section?: HomeSection
  connect?: ConnectionKind
}[] = [
  {
    icon: 'database',
    title: 'Bancos de dados',
    detail: 'Conecte e consulte PostgreSQL, MySQL e MongoDB.',
    connect: 'postgres'
  },
  {
    icon: 'redis',
    title: 'Redis',
    detail: 'Explore chaves e valores do cache.',
    section: 'redis'
  },
  { icon: 'kafka', title: 'Kafka', detail: 'Explore tópicos e mensagens.', connect: 'kafka' },
  {
    icon: 'docker',
    title: 'Docker',
    detail: 'Containers, imagens, volumes e redes.',
    section: 'docker'
  },
  {
    icon: 'code',
    title: 'Cliente HTTP',
    detail: 'Teste APIs e guarde as requisições.',
    section: 'http'
  },
  { icon: 'cloud', title: 'AWS', detail: 'Veja os recursos de uma conta.', connect: 'aws' },
  {
    icon: 'architecture',
    title: 'Arquiteturas',
    detail: 'Desenhe e compare sistemas.',
    section: 'architecture'
  }
]

export function Start({
  initialKind,
  onConnection,
  onProject,
  onTool
}: StartProps): React.JSX.Element {
  const connections = useRemote(useCallback(() => window.devforge.connections.list(), []))
  const projects = useRemote(useCallback(() => window.devforge.projects.list(), []))
  const [editing, setEditing] = useState<Connection | ConnectionKind | null>(initialKind)
  const [cloning, setCloning] = useState(false)
  const action = useAction()

  const projectName = (id: string | null): string | undefined =>
    projects.data?.find((project) => project.id === id)?.name

  const addProject = async (): Promise<void> => {
    const result = await action.run(window.devforge.projects.openFolder())
    if (result?.value) onProject(result.value.id)
  }

  const forget = async (project: Project): Promise<void> => {
    const own = connections.data?.filter((item) => item.projectId === project.id).length ?? 0
    const diagrams = await action.run(window.devforge.architecture.diagrams(project.id))
    if (!diagrams) return
    // Se o cofre não abrir, as requisições já não podem ser lidas nem perdidas
    const http = await window.devforge.http.collection(project.id)
    const requests = http.ok ? http.value.requests.filter((item) => item.url).length : 0
    const lost = [
      own > 0 && `as conexões salvas nele (${own})`,
      diagrams.value.length > 0 && `os diagramas dele (${diagrams.value.length})`,
      requests > 0 && `as requisições HTTP dele (${requests})`
    ].filter(Boolean)
    // Só pergunta quando há algo a perder: os arquivos do projeto nunca são apagados
    if (
      lost.length > 0 &&
      !window.confirm(
        `Tirar "${project.name}" da lista também apaga ${lost.join(', ')}. Os arquivos da pasta ficam. Continuar?`
      )
    ) {
      return
    }
    if (await action.run(window.devforge.projects.forget(project.id))) {
      forgetSimulator(project.id)
    }
    await Promise.all([projects.reload(), connections.reload()])
  }

  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing || cloning) return
    const focusSearch = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInput.current?.focus()
        searchInput.current?.select()
      }
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [editing, cloning])

  const searching = search.trim() !== ''
  const visibleProjects = projects.data?.filter(({ name, path }) => matches(search, name, path))
  const visibleConnections = connections.data
    ?.map((connection) => ({
      connection,
      details: [kindLabelOf(connection), describe(connection), projectName(connection.projectId)]
        .filter(Boolean)
        .join(' · ')
    }))
    .filter(({ connection, details }) => matches(search, connection.name, details))
  const existing = typeof editing === 'string' ? null : editing

  return (
    <main className="home">
      <header className="home-title">
        <div>
          <h1>Início</h1>
          <p>Seus projetos, conexões e ferramentas em um só lugar.</p>
        </div>
        <div className="home-actions">
          <label className="home-search">
            <Icon name="search" size={16} />
            <input
              ref={searchInput}
              type="search"
              aria-label="Buscar projetos e conexões"
              placeholder="Buscar"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {!search && <kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>}
          </label>
          <button className="button small" onClick={() => setEditing('postgres')}>
            <Icon name="plus" size={16} /> Nova conexão
          </button>
          <button className="button small" onClick={() => setCloning(true)}>
            <Icon name="branch" size={16} /> Clonar
          </button>
          <button className="button small primary" onClick={addProject} disabled={action.busy}>
            <Icon name="folder" size={16} /> Abrir pasta
          </button>
        </div>
      </header>
      <ErrorBox>{action.error ?? connections.error ?? projects.error}</ErrorBox>

      <div className="home-recent">
        <RecentList
          title="Projetos"
          empty={
            searching
              ? 'Nenhum projeto encontrado.'
              : 'Use “Abrir pasta” para acessar um projeto por aqui.'
          }
          showAll={searching}
          items={visibleProjects?.map((project) => (
            <li key={project.id}>
              <button
                className="recent-open"
                title={project.path}
                onClick={() => onProject(project.id)}
              >
                <Icon name="folder" />
                <span>
                  <strong>{project.name}</strong>
                  <span className="path">{project.path}</span>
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
        />
        <RecentList
          title="Conexões"
          empty={
            searching
              ? 'Nenhuma conexão encontrada.'
              : 'Use “Nova conexão” para salvar seu primeiro acesso.'
          }
          showAll={searching}
          items={visibleConnections?.map(({ connection, details }) => (
            <li key={connection.id}>
              <button
                className="recent-open"
                onClick={() => onConnection(connection.id)}
                title={`${connection.name} · ${details}`}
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
        />
      </div>

      <section className="home-section" aria-label="Ferramentas">
        <h2>Ferramentas</h2>
        <div className="home-tools">
          {TOOLS.map(({ icon, title, detail, section, connect }) => (
            <button
              key={title}
              onClick={() => (section ? onTool(section) : setEditing(connect ?? 'postgres'))}
            >
              <span className="tool-icon">
                <Icon name={icon} />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{detail}</small>
              </span>
            </button>
          ))}
        </div>
      </section>

      {cloning && <CloneDialog onProject={onProject} onClose={() => setCloning(false)} />}

      {editing && (
        <ConnectionForm
          projectId={existing?.projectId ?? null}
          connection={existing}
          initialKind={typeof editing === 'string' ? editing : undefined}
          onSaved={(connection) => {
            // Conexão nova abre direto; depois de editar, continua na lista
            if (!existing) return onConnection(connection.id)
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

const SHORT_LIST = 5

interface RecentListProps {
  title: string
  empty: string
  /** Durante a busca, a lista nunca é cortada */
  showAll: boolean
  /** undefined enquanto carrega */
  items: ReactNode[] | undefined
}

function RecentList({ title, empty, showAll, items }: RecentListProps): React.JSX.Element {
  const [expanded, setExpanded] = useState(false)
  const all = showAll || expanded
  return (
    <section className="home-section" aria-label={title}>
      <h2>
        {title} {items && <span>{items.length}</span>}
      </h2>
      {items?.length === 0 && <p className="hint">{empty}</p>}
      <ul className="recent">{all ? items : items?.slice(0, SHORT_LIST)}</ul>
      {!showAll && items && items.length > SHORT_LIST && (
        <button className="text-button" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Mostrar menos' : `Ver todos (${items.length})`}
        </button>
      )}
    </section>
  )
}
