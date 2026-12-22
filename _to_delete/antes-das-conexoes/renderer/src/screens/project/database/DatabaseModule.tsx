import { matches } from '../../../lib/search'
import { LOCAL } from '@shared/workspace'
import {
  type Ref,
  useImperativeHandle,
  useCallback,
  useMemo,
  useRef,
  useState,
  type FormEvent
} from 'react'
import type { Connection, QueryResult, SchemaTable } from '@shared/database'
import type { AgentId, Result } from '@shared/types'
import { CodeEditor } from '../../../components/CodeEditor'
import { Empty, ErrorBox } from '../../../components/ui'
import { useAction, useRemote } from '../../../lib/remote'
import { browseQuery, isDangerous } from '../../../lib/sql'
import { ConnectionForm } from './ConnectionForm'
import { ResultTable } from './ResultTable'

interface DatabaseModuleProps {
  control?: Ref<{ open: (target: string) => void }>
  initialId?: string
  create?: boolean
  projectId: string
  agent: AgentId
}

export function DatabaseModule({
  projectId,
  agent,
  initialId,
  create,
  control
}: DatabaseModuleProps): React.JSX.Element {
  const api = window.devforge.database
  const connections = useRemote(
    useCallback(() => (projectId === LOCAL ? api.all() : api.list(projectId)), [api, projectId])
  )
  const suggestion = useRemote(useCallback(() => api.suggest(projectId), [api, projectId]))
  const [chosenId, choose] = useState<string | null>(initialId ?? null)
  const [opened, setOpened] = useState<string[]>(initialId ? [initialId] : [])
  const [filter, setFilter] = useState('')
  const setChosenId = useCallback((id: string | null): void => {
    choose(id)
    if (id) setOpened((old) => (old.includes(id) ? old : [...old, id]))
  }, [])
  const [editing, setEditing] = useState<Connection | 'new' | null>(create ? 'new' : null)
  const [revision, setRevision] = useState<Record<string, number>>({})

  useImperativeHandle(
    control,
    () => ({
      open(target: string): void {
        if (target === 'new') setEditing('new')
        else {
          setEditing(null)
          setChosenId(target)
        }
      }
    }),
    [setChosenId]
  )
  const list = connections.data ?? []
  const current = list.find((c) => c.id === chosenId)
  const visible = list.filter((c) => matches(filter, c.name, c.host, c.port, c.database, c.kind))
  const saved = async (connection: Connection): Promise<void> => {
    await connections.reload()
    setChosenId(connection.id)
    setRevision((old) => ({ ...old, [connection.id]: (old[connection.id] ?? 0) + 1 }))
    setEditing(null)
  }

  return (
    <>
      <ErrorBox>{connections.error}</ErrorBox>
      {list.length > 0 && (
        <div className="toolbar">
          {current ? (
            <>
              <button className="button small" onClick={() => choose(null)}>
                Conexões
              </button>
              <strong>{current.name}</strong>
              <span className="path">
                {current.kind} · {current.host}:{current.port}/{current.database}
                {current.readOnly ? ' · Somente leitura' : ''}
              </span>
              <button
                className="button small"
                onClick={() => {
                  if (confirm('Salvar alterações fechará as abas desta conexão. Continuar?'))
                    setEditing(current)
                }}
              >
                Editar
              </button>
            </>
          ) : (
            <input
              type="search"
              className="grow"
              aria-label="Buscar conexão"
              placeholder="Nome, banco, host ou porta"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          <button className="button small primary" onClick={() => setEditing('new')}>
            Nova conexão
          </button>
        </div>
      )}
      {opened.length > 0 && (
        <div className="query-tabs">
          {opened
            .map((id) => list.find((c) => c.id === id))
            .map(
              (c) =>
                c && (
                  <div key={c.id} className={current?.id === c.id ? 'selected' : ''}>
                    <button
                      title={c.host + ':' + c.port + '/' + c.database}
                      onClick={() => choose(c.id)}
                    >
                      {c.name}
                    </button>
                    <button
                      aria-label={'Fechar ' + c.name}
                      onClick={() => {
                        if (confirm('Fechar ' + c.name + ' e descartar as abas de consulta?')) {
                          setOpened((ids) => ids.filter((id) => id !== c.id))
                          if (current?.id === c.id) choose(null)
                        }
                      }}
                    >
                      ×
                    </button>
                  </div>
                )
            )}
        </div>
      )}
      {!current && list.length > 0 && (
        <>
          <p className="hint">
            Abra uma conexão para consultar o esquema. As abas ficam disponíveis durante a sessão.
          </p>
          <ul className="list">
            {visible.map((c) => (
              <li key={c.id}>
                <div className="grow">
                  <strong>{c.name}</strong>
                  <span className="path">
                    {c.kind} · {c.host}:{c.port}/{c.database}
                    {c.readOnly ? ' · Somente leitura' : ''}
                  </span>
                </div>
                <Test connection={c} />
                <button
                  className="button small"
                  onClick={() => {
                    if (
                      !opened.includes(c.id) ||
                      confirm('Salvar alterações fechará as abas desta conexão. Continuar?')
                    )
                      setEditing(c)
                  }}
                >
                  Editar
                </button>
                <button className="button small accent" onClick={() => setChosenId(c.id)}>
                  Abrir
                </button>
              </li>
            ))}
          </ul>
          {!visible.length && <p>Nenhuma conexão encontrada.</p>}
        </>
      )}
      {connections.data && list.length === 0 && (
        <div className="empty">
          <h2>Nenhuma conexão ainda</h2>
          <p>
            {suggestion.data
              ? 'Encontrei um banco no Docker Compose deste projeto e já preenchi os dados.'
              : 'Conecte um PostgreSQL, MySQL ou MongoDB para ver as tabelas e rodar consultas.'}
          </p>
          <button
            className="button accent"
            disabled={suggestion.loading}
            onClick={() => setEditing('new')}
          >
            Conectar banco
          </button>
        </div>
      )}
      {list
        .filter((c) => opened.includes(c.id))
        .map((c) => (
          <div
            className="db-session"
            hidden={current?.id !== c.id}
            key={c.id + ':' + (revision[c.id] ?? 0)}
          >
            <Workbench connection={c} projectId={projectId} agent={agent} />
          </div>
        ))}
      {editing && (
        <ConnectionForm
          projectId={editing === 'new' ? projectId : editing.projectId}
          connection={editing === 'new' ? null : editing}
          // A sugestão serve para a primeira conexão; as próximas são de outros ambientes
          suggestion={list.length === 0 ? suggestion.data : null}
          onSaved={saved}
          onRemoved={() => {
            setChosenId(null)
            setEditing(null)
            void connections.reload()
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function Test({ connection }: { connection: Connection }): React.JSX.Element {
  const action = useAction()
  const [status, setStatus] = useState('')
  return (
    <>
      <span role="status" className="hint">
        {action.error || status}
      </span>
      <button
        disabled={action.busy}
        className="button small"
        onClick={async () => {
          setStatus('')
          const res = await action.run(window.devforge.database.test(connection))
          if (res) setStatus(res.value)
        }}
      >
        {action.busy ? 'Testando…' : 'Testar'}
      </button>
    </>
  )
}
interface WorkbenchProps {
  projectId: string
  connection: Connection
  agent: AgentId
}

function Workbench({ projectId, connection, agent }: WorkbenchProps): React.JSX.Element {
  const { id, kind, readOnly } = connection
  const schema = useRemote(useCallback(() => window.devforge.database.schema(id), [id]))
  const [filter, setFilter] = useState('')
  const visibleTables = useMemo(() => {
    const term = filter.trim().toLowerCase()
    if (!term) return schema.data
    return schema.data?.filter(
      (table) =>
        `${table.schema}.${table.name}`.toLowerCase().includes(term) ||
        table.columns.some((column) => column.name.toLowerCase().includes(term))
    )
  }, [schema.data, filter])
  type Page = { table: SchemaTable; index: number }
  const [history, setHistory] = useState<string[]>([])
  type Tab = { more?: boolean; page?: Page; id: number; text: string; result: QueryResult | null }
  const next = useRef(2)
  const [tabs, setTabs] = useState<Tab[]>([{ id: 1, text: '', result: null }])
  const [active, setActive] = useState(1)
  const { text, result, page, more } = tabs.find((tab) => tab.id === active)!
  const update = (patch: Partial<Tab>, target = active): void =>
    setTabs((list) => list.map((tab) => (tab.id === target ? { ...tab, ...patch } : tab)))
  const setText = (value: string): void => update({ text: value, page: undefined })
  const add = (value = ''): number => {
    const id = next.current++
    setTabs((list) => [...list, { id, text: value, result: null }])
    setActive(id)
    action.clear()
    return id
  }
  const close = (tab: Tab): void => {
    if (tab.text.trim() && !window.confirm('Fechar a consulta ' + tab.id + ' e descartar o texto?'))
      return
    const rest = tabs.filter((t) => t.id !== tab.id)
    setTabs(rest)
    if (active === tab.id) setActive(rest[rest.length - 1].id)
    action.clear()
  }
  const [request, setRequest] = useState('')

  const [pending, setPending] = useState<string | null>(null)
  const action = useAction()
  const selection = useRef<() => string>(() => '')

  const completion = useMemo(
    () =>
      Object.fromEntries(
        (schema.data ?? []).map((t) => [t.name, t.columns.map((column) => column.name)])
      ),
    [schema.data]
  )

  const cancellable = async <T,>(
    start: (requestId: string) => Promise<Result<T>>
  ): Promise<{ value: T } | null> => {
    const requestId = crypto.randomUUID()
    setPending(requestId)
    const done = await action.run(start(requestId))
    setPending(null)
    return done
  }

  const run = async (query: string, target = active, navigation?: Page): Promise<void> => {
    if (action.busy) return
    if (
      kind !== 'mongo' &&
      !readOnly &&
      isDangerous(query) &&
      !window.confirm(
        `Este comando afeta a tabela inteira em "${connection.name}". Rodar mesmo assim?`
      )
    ) {
      return
    }
    const paging = navigation ?? (query === text ? page : undefined)
    // Leia uma linha extra apenas no navegador de tabelas para detectar a última página.
    const statement = paging ? browseQuery(paging.table, kind, paging.index, true) : query
    update({ result: null, page: paging }, target)
    const done = await cancellable((requestId) =>
      window.devforge.database.run(id, statement, requestId)
    )
    if (!done) return
    const more = !!paging && done.value.rows.length > 100
    update(
      { result: more ? { ...done.value, rows: done.value.rows.slice(0, 100) } : done.value, more },
      target
    )
    setHistory((old) => [query, ...old.filter((q) => q !== query)].slice(0, 30))
    if (done.value.affected !== null) void schema.reload()
  }

  const generate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const done = await cancellable((requestId) =>
      window.devforge.ai.ask(
        { projectId, agent, mode: 'sql', text: request, connectionId: id, history: [] },
        requestId
      )
    )
    if (done) {
      if (text.trim()) add(done.value.text)
      else setText(done.value.text)
    }
  }

  const browse = (table: SchemaTable, index = 0, replace = false): void => {
    const query = browseQuery(table, kind, index)
    const target = !replace && text.trim() && text !== query ? add(query) : active
    update({ text: query }, target)
    void run(query, target, kind === 'mongo' ? undefined : { table, index })
  }
  return (
    <div className="workbench">
      <aside className="panel tables" aria-label="Tabelas">
        <div className="panel-title">
          <span>{kind === 'mongo' ? 'Coleções' : 'Tabelas'}</span>
          <button className="text-button end" onClick={schema.reload}>
            Atualizar
          </button>
        </div>
        <input
          type="search"
          className="schema-search"
          aria-label="Filtrar tabelas, coleções ou colunas"
          placeholder={kind === 'mongo' ? 'Buscar coleção' : 'Buscar tabela ou coluna'}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
        <div className="tables-list">
          {schema.error && <p className="hint pad">{schema.error}</p>}
          {schema.loading && !schema.data && <p className="hint pad">Carregando…</p>}
          {schema.data?.length === 0 && <p className="hint pad">Este banco está vazio.</p>}
          {Boolean(schema.data?.length) && visibleTables?.length === 0 && (
            <p className="hint pad" role="status">
              Nenhum resultado.
            </p>
          )}
          {visibleTables?.map((table) => (
            <details key={`${table.schema}.${table.name}`}>
              <summary>
                <span title={`${table.schema}.${table.name}`}>
                  {kind === 'postgres' && table.schema !== 'public' ? table.schema + '.' : ''}
                  {table.name}
                </span>
                {table.type === 'view' && <small>view</small>}
              </summary>
              <button className="text-button" disabled={action.busy} onClick={() => browse(table)}>
                Ver dados
              </button>
              <ul>
                {table.columns.map((column) => (
                  <li key={column.name}>
                    <span>
                      {column.name}
                      {column.primaryKey && <small> PK</small>}
                    </span>
                    <span title={column.type}>{column.type}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </aside>
      <div className="query">
        <div className="query-tabs">
          {tabs.map((tab) => (
            <div key={tab.id} className={tab.id === active ? 'selected' : ''}>
              <button
                disabled={action.busy}
                aria-pressed={tab.id === active}
                onClick={() => {
                  setActive(tab.id)
                  action.clear()
                }}
              >
                Consulta {tab.id}
              </button>
              {tabs.length > 1 && (
                <button
                  disabled={action.busy}
                  aria-label={'Fechar consulta ' + tab.id}
                  onClick={() => close(tab)}
                >
                  ×
                </button>
              )}
            </div>
          ))}
          <button aria-label="Nova consulta" disabled={action.busy} onClick={() => add()}>
            ＋
          </button>
        </div>
        {projectId !== LOCAL && (
          <form className="ask" onSubmit={generate}>
            <input
              aria-label="Descreva a consulta que você quer"
              placeholder="Descreva a consulta e a IA escreve, sem rodar"
              value={request}
              onChange={(event) => setRequest(event.target.value)}
            />
            <button className="button small" disabled={action.busy || !request.trim()}>
              Escrever
            </button>
          </form>
        )}
        <div className="panel editor-panel">
          <CodeEditor
            key={active}
            kind={kind}
            value={text}
            completion={completion}
            onChange={setText}
            onRun={run}
            selectionRef={selection}
          />
        </div>
        <div className="toolbar">
          <button
            className="button small accent"
            disabled={action.busy || !text.trim()}
            onClick={() => run(selection.current())}
          >
            Rodar
          </button>
          {history.length > 0 && (
            <select
              aria-label="Histórico de consultas"
              disabled={action.busy}
              value=""
              onChange={(e) => add(history[Number(e.target.value)])}
            >
              <option disabled value="">
                Histórico
              </option>
              {history.map((q, i) => (
                <option key={i} value={i}>
                  {q.slice(0, 80)}
                </option>
              ))}
            </select>
          )}
          {kind !== 'mongo' && (
            <button
              className="button small"
              disabled={action.busy || !/^\s*select\b/i.test(text)}
              onClick={() => void run('EXPLAIN ' + text)}
            >
              Plano
            </button>
          )}
          {page && (
            <>
              <button
                className="button small"
                disabled={!page.index || action.busy}
                onClick={() => browse(page.table, page.index - 1, true)}
              >
                Anterior
              </button>
              <span>Página {page.index + 1}</span>
              <button
                className="button small"
                disabled={action.busy || !result || !more}
                onClick={() => browse(page.table, page.index + 1, true)}
              >
                Próxima
              </button>
            </>
          )}
          {pending && (
            <button
              className="button small"
              onClick={() => void window.devforge.requests.cancel(pending)}
            >
              Cancelar
            </button>
          )}
          {!page && (
            <span className="hint">
              {action.busy
                ? 'Trabalhando…'
                : 'Ctrl+Enter roda. Selecione um trecho para rodar só ele.'}
            </span>
          )}
        </div>
        <ErrorBox>{action.error}</ErrorBox>
        {result && <ResultTable key={active} result={result} />}
        {!result && !action.error && !action.busy && text === '' && (
          <Empty title="Escreva uma consulta">
            Ou abra uma tabela ao lado e clique em &ldquo;Ver dados&rdquo;.
          </Empty>
        )}
      </div>
    </div>
  )
}
