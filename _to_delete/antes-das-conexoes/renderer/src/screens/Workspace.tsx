import { useState, useEffect, useRef, useCallback, type ComponentProps } from 'react'
import { ConceptsModule } from './project/ConceptsModule'
import { LOCAL } from '@shared/workspace'
import type { Connection } from '@shared/database'
import type { Project } from '@shared/types'
import { DATABASES } from '@shared/types'
import { Icon } from '../components/Icon'
import { ErrorBox } from '../components/ui'
import { useRemote, useAction } from '../lib/remote'
import { Home } from './Home'
import { DatabaseModule } from './project/database/DatabaseModule'
import { RedisModule } from './project/RedisModule'
import { DockerModule } from './project/DockerModule'

import { KafkaModule } from './project/kafka/KafkaModule'
import { AwsModule } from './project/AwsModule'
import { ArchitectureModule } from './project/architecture/ArchitectureModule'
import './workspace.css'

const tools = [
  ['start', 'overview', 'Aplicativos', 'Todos os módulos'],
  ['projects', 'folder', 'Projetos', 'Pastas, terminal e agentes'],
  ['terminal', 'terminal', 'Terminal', 'Shell, Claude Code e Codex'],
  ['database', 'database', 'Bancos de dados', 'PostgreSQL, MySQL e MongoDB'],
  ['redis', 'redis', 'Redis', 'Chaves, valores e expiração'],
  ['docker', 'docker', 'Docker', 'Containers, imagens, redes e volumes'],

  ['kafka', 'kafka', 'Kafka', 'Tópicos, mensagens e grupos'],
  ['aws', 'cloud', 'AWS', 'EC2, RDS, Lambda e S3'],
  ['concepts', 'book', 'Conceitos', 'Guias e listas de verificação'],
  ['architecture', 'architecture', 'Arquiteturas', 'Diagramas e modelos Mermaid']
] as const
type Tool = (typeof tools)[number][0]
type Props = ComponentProps<typeof Home>
type Open = (id: Tool, connection?: string) => void
const norm = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

export function Workspace(props: Props): React.JSX.Element {
  const [active, setActive] = useState<Tool>('start')
  const [db, setDb] = useState<string>()
  const dbRef = useRef<{ open: (target: string) => void }>(null)
  const [search, setSearch] = useState(false)
  const open: Open = (id, connection) => {
    setSearch(false)
    if (id === 'database') {
      if (dbRef.current && connection) dbRef.current.open(connection)
      else if (!dbRef.current) setDb(connection ?? '')
    }
    setActive(id)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent): void => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const tool = tools.find((t) => t[0] === active)!
  return (
    <div className="app studio">
      <nav className="rail" aria-label="Área de trabalho">
        <button
          className="brand"
          title="DevForge"
          aria-label="DevForge"
          onClick={() => open('start')}
        >
          <span className="logo" />
        </button>
        <button
          className="find"
          title="Buscar (Ctrl K)"
          aria-label="Buscar"
          onClick={() => setSearch(true)}
        >
          <Icon name="search" />
        </button>
        {tools.map(([id, icon, label]) => (
          <button
            key={id}
            className="rail-item"
            title={label}
            aria-label={label}
            aria-current={active === id ? 'page' : undefined}
            onClick={() => open(id)}
          >
            <Icon name={icon} size={21} />
          </button>
        ))}
      </nav>
      <main className={'project ' + active}>
        {active === 'start' ? (
          <Start {...props} open={open} />
        ) : active === 'projects' ? (
          <Home {...props} />
        ) : (
          <>
            <header className="tool-head">
              <div className="eyebrow">Área de trabalho / {tool[3]}</div>
              <h1>{tool[2]}</h1>
            </header>
            {active !== 'database' && (
              <div className="module">
                {active === 'terminal' && <Terminals {...props} />}
                {active === 'concepts' && <ConceptsModule projectId={LOCAL} />}
                {active === 'redis' && <RedisModule projectId={LOCAL} />}
                {active === 'docker' && <DockerModule projectId={LOCAL} />}

                {active === 'kafka' && <KafkaModule projectId={LOCAL} />}
                {active === 'aws' && <AwsModule projectId={LOCAL} />}
                {active === 'architecture' && <ArchitectureModule projectId={LOCAL} />}
              </div>
            )}
          </>
        )}
        {(active === 'database' || db !== undefined) && (
          <div className="module local-db" hidden={active !== 'database'}>
            <DatabaseModule
              control={dbRef}
              projectId={LOCAL}
              agent="claude"
              initialId={db === 'new' ? undefined : db || undefined}
              create={db === 'new'}
            />
          </div>
        )}
      </main>
      {search && <Finder {...props} open={open} close={() => setSearch(false)} />}
    </div>
  )
}

function useCatalog(): {
  projects: ReturnType<typeof useRemote<Project[]>>
  connections: ReturnType<typeof useRemote<Connection[]>>
} {
  const projects = useRemote(useCallback(() => window.devforge.projects.list(), []))
  const connections = useRemote(useCallback(() => window.devforge.database.all(), []))
  return { projects, connections }
}

function Start({ onNew, onOpen, open }: Props & { open: Open }): React.JSX.Element {
  const { projects, connections } = useCatalog()
  const [filter, setFilter] = useState('')
  const picker = useRef<HTMLDialogElement>(null)
  const action = useAction()
  const folder = async (): Promise<void> => {
    const result = await action.run(window.devforge.projects.openFolder())
    if (result?.value) onOpen(result.value)
  }
  const [tab, setTab] = useState('Tudo')
  const [stars, setStars] = useState<string[]>(() => {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem('devforge.stars') ?? '[]')
      return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
    } catch {
      return []
    }
  })
  const [warning, setWarning] = useState('')
  const favorite = (id: string): void => {
    const next = stars.includes(id) ? stars.filter((old) => old !== id) : [...stars, id]
    setStars(next)
    try {
      localStorage.setItem('devforge.stars', JSON.stringify(next))
    } catch {
      setWarning('Os favoritos ficarão disponíveis apenas nesta sessão.')
    }
  }
  const [query, setQuery] = useState('')
  const apps = tools.filter(
    ([id, , title, desc]) =>
      id !== 'start' &&
      norm(query.trim())
        .split(/\s+/)
        .every((word) => norm(title + ' ' + desc).includes(word))
  )
  const owners = new Map(projects.data?.map((p) => [p.id, p]))
  const items = [
    ...(connections.data ?? [])
      .map((c) => {
        const owner = owners.get(c.projectId)
        const label = DATABASES.find((d) => d.id === c.kind)?.label ?? c.kind
        return {
          id: c.id,
          name: c.name,
          path: c.host + ':' + c.port + '/' + c.database,
          kind: c.kind,
          label,
          context: owner?.name ?? 'Avulsa',
          db: c,
          run: () => open('database', c.id)
        }
      })
      .filter((item) => item.db.projectId === LOCAL || owners.has(item.db.projectId)),
    ...(projects.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      path: p.path,
      kind: 'folder',
      label: 'Projeto',
      context: 'Pasta local',
      db: null,
      run: () => onOpen(p)
    }))
  ]
  const visible = items
    .filter((item) => {
      if (tab === 'Favoritos' && !stars.includes(item.id)) return false
      if (tab === 'Bancos' && !item.db) return false
      if (tab === 'Projetos' && item.db) return false
      const haystack = norm([item.name, item.path, item.kind, item.context, item.label].join(' '))
      return norm(filter.trim())
        .split(/\s+/)
        .every((term) => haystack.includes(term))
    })
    .sort((a, b) => Number(stars.includes(b.id)) - Number(stars.includes(a.id)))
  return (
    <div className="start-body">
      <header>
        <h1>Aplicativos</h1>
        <div className="row">
          <button className="button" disabled={action.busy} onClick={folder}>
            <Icon name="folder" size={17} />
            Abrir pasta
          </button>
          <button className="button primary" onClick={() => picker.current?.showModal()}>
            <Icon name="plus" size={17} />
            Nova conexão
          </button>
        </div>
      </header>
      <dialog className="finder" ref={picker} aria-label="Nova conexão">
        <div className="start-title">
          <h2>Nova conexão</h2>
          <button onClick={() => picker.current?.close()}>Cancelar</button>
        </div>
        {tools
          .filter((t) => ['database', 'redis', 'kafka', 'aws'].includes(t[0]))
          .map(([id, icon, label, desc]) => (
            <button
              key={id}
              className="catalog-row"
              onClick={() => {
                picker.current?.close()
                open(id, id === 'database' ? 'new' : undefined)
              }}
            >
              <Icon name={icon} />
              <span>
                <strong>{label}</strong>
                <small>{desc}</small>
              </span>
              <Icon name="arrow" />
            </button>
          ))}
      </dialog>
      <ErrorBox>{projects.error ?? connections.error ?? action.error}</ErrorBox>
      <label className="catalog-search app-search">
        <Icon name="search" size={18} />
        <input
          type="search"
          placeholder="Buscar aplicativo ou recurso"
          aria-label="Buscar aplicativo"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && apps[0]) open(apps[0][0])
          }}
        />
        <kbd>Ctrl K · Busca global</kbd>
      </label>
      <div className="apps">
        {apps.map(([id, icon, title, desc]) => (
          <button key={id} className={'app-link tile-' + id} onClick={() => open(id)}>
            <span>
              <Icon name={icon} size={24} />
            </span>
            <div>
              <strong>{title}</strong>
              <small>{desc}</small>
            </div>
          </button>
        ))}
        {!apps.length && <p className="hint">Nenhum aplicativo encontrado.</p>}
      </div>
      <h2>Projetos e conexões</h2>
      <div className="shelf">
        <div className="scope-tabs">
          {['Tudo', 'Favoritos', 'Bancos', 'Projetos'].map((label) => (
            <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
              {label}
            </button>
          ))}
        </div>
        <label className="catalog-search">
          <Icon name="search" size={16} />
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Nome, servidor ou pasta"
            aria-label="Filtrar área de trabalho"
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) visible[0]?.run()
            }}
          />
        </label>
      </div>
      {warning && <p role="status">{warning}</p>}
      <div className="directory">
        <div className="directory-line directory-head">
          <span>Nome e localização</span>
          <span>Tipo</span>
          <span>Vínculo</span>
        </div>
        {visible.map((item) => (
          <div key={item.id} className="directory-entry">
            <button className="directory-line" onClick={item.run}>
              <span className="entry-label">
                <span className={'glyph ' + item.kind}>
                  <Icon name={item.db ? 'database' : 'folder'} size={18} />
                </span>
                <span>
                  <strong>
                    {item.name}
                    {item.db?.readOnly && <em>Leitura</em>}
                  </strong>
                  <small title={item.path}>{item.path}</small>
                </span>
              </span>
              <span>{item.label}</span>
              <span title={item.context}>{item.context}</span>
            </button>
            <div className="entry-actions">
              {item.db && <Probe connection={item.db} />}
              <button
                className="pin"
                aria-label={'Favorito · ' + item.name}
                title={stars.includes(item.id) ? 'Desafixar' : 'Favoritar'}
                aria-pressed={stars.includes(item.id)}
                onClick={() => favorite(item.id)}
              >
                <Icon name="star" size={17} />
              </button>
            </div>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="first-use">
            {projects.loading || connections.loading
              ? 'Carregando…'
              : filter
                ? 'Nenhum resultado.'
                : tab === 'Favoritos'
                  ? 'Use a estrela ao lado de um banco ou projeto para fixá-lo aqui.'
                  : 'Nenhum item nesta lista.'}
            {filter ? (
              <button onClick={() => setFilter('')}>Limpar busca</button>
            ) : tab === 'Projetos' ? (
              <button onClick={onNew}>Novo projeto</button>
            ) : (
              tab !== 'Favoritos' && (
                <button onClick={() => picker.current?.showModal()}>Adicionar conexão</button>
              )
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Probe({ connection }: { connection: Connection }): React.JSX.Element {
  const [status, setStatus] = useState<string>()
  const action = useAction()
  const check = async (): Promise<void> => {
    setStatus(undefined)
    const result = await action.run(window.devforge.database.test(connection))
    if (result) setStatus(result.value)
  }
  return (
    <div className="probe">
      <button
        disabled={action.busy}
        className={action.error ? 'bad' : status ? 'good' : ''}
        onClick={check}
        aria-label={'Testar ' + connection.name}
      >
        <Icon name="pulse" size={15} />
        {action.busy ? 'Testando' : action.error ? 'Falhou' : status ? 'OK' : 'Testar'}
      </button>
      {(status || action.error) && <span role="status">{action.error ?? status}</span>}
    </div>
  )
}

function Finder({
  open,
  onOpen,
  close
}: Props & { open: Open; close: () => void }): React.JSX.Element {
  const { projects, connections } = useCatalog()
  const owners = new Map(projects.data?.map((p) => [p.id, p]))
  const ref = useRef<HTMLDialogElement>(null)
  const [q, setQ] = useState('')
  const [index, setIndex] = useState(0)
  useEffect(() => {
    ref.current?.showModal()
    ref.current?.querySelector('input')?.focus()
  }, [])
  const rows = [
    ...tools.map(([id, icon, label, desc]) => ({ icon, label, desc, run: () => open(id) })),
    ...(projects.data ?? []).map((p) => ({
      icon: 'folder' as const,
      label: p.name,
      desc: p.path,
      run: () => onOpen(p)
    })),
    ...(connections.data ?? [])
      .filter((c) => c.projectId === LOCAL || owners.has(c.projectId))
      .map((c) => {
        const owner = owners.get(c.projectId)
        return {
          icon: 'database' as const,
          label: c.name,
          desc:
            (owner?.name ?? 'Avulsa') +
            ' · ' +
            c.kind +
            ' · ' +
            c.host +
            ':' +
            c.port +
            '/' +
            c.database,
          run: () => open('database', c.id)
        }
      })
  ].filter((row) =>
    norm(q.trim())
      .split(/\s+/)
      .every((term) => norm(row.label + ' ' + row.desc).includes(term))
  )
  const selected = Math.min(index, Math.max(rows.length - 1, 0))
  useEffect(() => {
    ref.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return (
    <dialog className="finder" ref={ref} onClose={close} aria-label="Busca global">
      <div className="toolbar">
        <Icon name="search" />
        <input
          aria-label="Busca global"
          placeholder="Ferramentas, projetos e conexões"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setIndex(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) rows[selected]?.run()
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setIndex(
                Math.max(0, Math.min(rows.length - 1, selected + (e.key === 'ArrowDown' ? 1 : -1)))
              )
            }
          }}
        />
        <button onClick={close}>Esc</button>
      </div>
      <ErrorBox>{projects.error ?? connections.error}</ErrorBox>
      <div className="matches">
        {rows.map(({ label, desc, icon, run }, i) => (
          <button
            key={i}
            aria-current={selected === i || undefined}
            className="catalog-row"
            onClick={run}
          >
            <Icon name={icon} />
            <span>
              <strong>{label}</strong>
              <small>{desc}</small>
            </span>
          </button>
        ))}
        {!rows.length && <p className="hint">Nenhum resultado.</p>}
      </div>
    </dialog>
  )
}

function Terminals({ onOpen }: Props): React.JSX.Element {
  const { data, error } = useRemote(useCallback(() => window.devforge.projects.list(), []))
  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      <p className="hint">Escolha o projeto para abrir o terminal.</p>
      {data?.map((p) => (
        <button
          className="catalog-row"
          key={p.id}
          onClick={() => onOpen(p, { module: 'terminal' })}
        >
          <Icon name="terminal" />
          <span>
            {p.name}
            <small>{p.path}</small>
          </span>
        </button>
      ))}
      {data?.length === 0 && <p>Abra uma pasta em Projetos para começar.</p>}
    </>
  )
}
