import { useState, useEffect, useRef, useCallback, type ComponentProps } from 'react'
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
import { NetworksModule } from './project/NetworksModule'
import { KafkaModule } from './project/kafka/KafkaModule'
import { AwsModule } from './project/AwsModule'
import { ArchitectureModule } from './project/architecture/ArchitectureModule'
import './workspace.css'

const tools = [
  ['start', 'overview', 'Início', 'Área de trabalho'],
  ['projects', 'folder', 'Projetos', 'Pastas, terminal e agentes'],
  ['database', 'database', 'Bancos de dados', 'PostgreSQL, MySQL e MongoDB'],
  ['redis', 'redis', 'Redis', 'Chaves, valores e expiração'],
  ['docker', 'docker', 'Docker', 'Containers, imagens e volumes'],
  ['networks', 'network', 'Redes', 'IPs e portas do Docker'],
  ['kafka', 'kafka', 'Kafka', 'Tópicos, mensagens e grupos'],
  ['aws', 'cloud', 'AWS', 'EC2, RDS, Lambda e S3'],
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
        <button className="brand" onClick={() => open('start')}>
          <span className="logo" />
          DevForge
        </button>
        <button className="find" onClick={() => setSearch(true)}>
          <Icon name="search" size={16} />
          Buscar <kbd>Ctrl K</kbd>
        </button>
        {tools.map(([id, icon, label], index) => (
          <div key={id}>
            {index === 2 && <h3>Ferramentas</h3>}
            {index === 6 && <h3>Integrações</h3>}
            {index === 8 && <h3>Design</h3>}
            <button
              className="rail-item"
              aria-current={active === id ? 'page' : undefined}
              onClick={() => open(id)}
            >
              <Icon name={icon} size={18} />
              {label}
            </button>
          </div>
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
                {active === 'redis' && <RedisModule />}
                {active === 'docker' && <DockerModule projectId={LOCAL} />}
                {active === 'networks' && <NetworksModule projectId={LOCAL} />}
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
  const connections = useRemote(useCallback(() => window.devforge.database.list(LOCAL), []))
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
  const visible = connections.data?.filter((c) =>
    norm([c.name, c.host, c.port, c.database, c.kind].join(' ')).includes(norm(filter.trim()))
  )
  return (
    <div className="start-body">
      <header>
        <div>
          <div className="eyebrow">DevForge</div>
          <h1>Área de trabalho</h1>
        </div>
        <button className="button primary" onClick={() => picker.current?.showModal()}>
          <Icon name="plus" size={17} />
          Nova conexão
        </button>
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
      <div className="quick">
        {tools
          .filter((t) => ['database', 'redis', 'docker', 'aws'].includes(t[0]))
          .map(([id, icon, label, desc]) => (
            <button key={id} onClick={() => open(id)}>
              <Icon name={icon} size={23} />
              <strong>{label}</strong>
              <small>{desc}</small>
            </button>
          ))}
      </div>
      <div className="start-panels">
        <section>
          <div className="start-title">
            <h2>Conexões avulsas</h2>
            <span>{connections.data?.length}</span>
          </div>
          <input
            className="tool-filter"
            placeholder="Filtrar por nome, servidor ou banco"
            aria-label="Filtrar conexões"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <ErrorBox>{connections.error}</ErrorBox>
          {visible?.map((c) => (
            <button className="catalog-row" key={c.id} onClick={() => open('database', c.id)}>
              <Icon name="database" size={18} />
              <span>
                <strong>{c.name}</strong>
                <small>
                  {DATABASES.find((d) => d.id === c.kind)?.label} · {c.host}:{c.port}/{c.database}
                </small>
              </span>
              {c.readOnly && <em>Somente leitura</em>}
              <Icon name="arrow" size={16} />
            </button>
          ))}
          {visible?.length === 0 &&
            (filter ? (
              <p className="hint">Nenhuma conexão encontrada.</p>
            ) : (
              <div className="first-use">
                <Icon name="database" size={28} />
                <strong>Conecte seu primeiro banco</strong>
                <p>Use PostgreSQL, MySQL ou MongoDB sem abrir uma pasta.</p>
                <button onClick={() => open('database', 'new')}>Adicionar conexão →</button>
              </div>
            ))}
        </section>
        <section>
          <div className="start-title">
            <h2>Projetos recentes</h2>
            <button onClick={() => open('projects')}>Ver todos</button>
          </div>
          <ErrorBox>{projects.error ?? action.error}</ErrorBox>
          {projects.data?.slice(0, 5).map((p) => (
            <button className="catalog-row" key={p.id} onClick={() => onOpen(p)}>
              <Icon name="folder" size={19} />
              <span>
                <strong>{p.name}</strong>
                <small>{p.path}</small>
              </span>
              <Icon name="arrow" size={16} />
            </button>
          ))}
          {projects.data?.length === 0 && (
            <p className="hint">
              Abra um projeto para acessar o terminal, as conexões vinculadas e a arquitetura do
              código.
            </p>
          )}
          <div className="row">
            <button className="button small" disabled={action.busy} onClick={folder}>
              Abrir pasta
            </button>
            <button className="button small" onClick={onNew}>
              Novo projeto
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}

function Finder({
  open,
  onOpen,
  close
}: Props & { open: Open; close: () => void }): React.JSX.Element {
  const { projects, connections } = useCatalog()
  const linked = useRemote(
    useCallback(async () => {
      const list = await window.devforge.projects.list()
      if (!list.ok) return list
      const results = await Promise.all(
        list.value.map(async (p) => ({ p, result: await window.devforge.database.list(p.id) }))
      )
      return {
        ok: true as const,
        value: results.flatMap(({ p, result }) =>
          result.ok ? result.value.map((c) => ({ p, c })) : []
        )
      }
    }, [])
  )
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
    ...(connections.data ?? []).map((c) => ({
      icon: 'database' as const,
      label: c.name,
      desc: 'Avulsa · ' + c.kind + ' · ' + c.host + ':' + c.port + '/' + c.database,
      run: () => open('database', c.id)
    })),
    ...(linked.data ?? []).map(({ p, c }) => ({
      icon: 'database' as const,
      label: c.name,
      desc: p.name + ' · ' + c.kind + ' · ' + c.host + ':' + c.port + '/' + c.database,
      run: () => onOpen(p, { module: 'database', connectionId: c.id })
    }))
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
