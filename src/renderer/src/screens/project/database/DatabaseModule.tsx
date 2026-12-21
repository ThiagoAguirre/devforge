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
  const connections = useRemote(useCallback(() => api.list(projectId), [api, projectId]))
  const suggestion = useRemote(useCallback(() => api.suggest(projectId), [api, projectId]))
  const [chosenId, setChosenId] = useState<string | null>(initialId ?? null)
  const [editing, setEditing] = useState<Connection | 'new' | null>(create ? 'new' : null)
  const [revision, setRevision] = useState(0)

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
    []
  )
  const list = connections.data ?? []
  const current = chosenId
    ? list.find((item) => item.id === chosenId)
    : projectId === LOCAL
      ? undefined
      : list[0]

  const saved = async (connection: Connection): Promise<void> => {
    await connections.reload()
    setChosenId(connection.id)
    setRevision((value) => value + 1)
    setEditing(null)
  }

  return (
    <>
      <div className="toolbar">
        {list.length > 0 && (
          <label className="inline-field">
            Conexão
            <select value={current?.id ?? ''} onChange={(event) => setChosenId(event.target.value)}>
              {!current && (
                <option value="" disabled>
                  Selecione uma conexão
                </option>
              )}
              {list.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.readOnly ? ' (somente leitura)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        {current && (
          <button className="button small" onClick={() => setEditing(current)}>
            Editar
          </button>
        )}
        {current && (
          <span className="path">
            {current.host}:{current.port}/{current.database}
          </span>
        )}
        {list.length > 0 && (
          <button className="button small" onClick={() => setEditing('new')}>
            Nova conexão
          </button>
        )}
      </div>
      <ErrorBox>{connections.error}</ErrorBox>
      {connections.data && list.length > 0 && !current && (
        <p className="hint">
          {chosenId
            ? 'A conexão escolhida não está disponível. Selecione outra acima.'
            : 'Escolha uma conexão acima para carregar as tabelas.'}
        </p>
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
      {current && (
        <Workbench
          key={`${current.id}:${revision}`}
          projectId={projectId}
          connection={current}
          agent={agent}
        />
      )}
      {editing && (
        <ConnectionForm
          projectId={projectId}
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
  type Tab = { id: number; text: string; result: QueryResult | null }
  const next = useRef(2)
  const [tabs, setTabs] = useState<Tab[]>([{ id: 1, text: '', result: null }])
  const [active, setActive] = useState(1)
  const { text, result } = tabs.find((tab) => tab.id === active)!
  const update = (patch: Partial<Tab>, target = active): void =>
    setTabs((list) => list.map((tab) => (tab.id === target ? { ...tab, ...patch } : tab)))
  const setText = (value: string): void => update({ text: value })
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

  const run = async (query: string, target = active): Promise<void> => {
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
    update({ result: null }, target)
    const done = await cancellable((requestId) =>
      window.devforge.database.run(id, query, requestId)
    )
    if (!done) return
    update({ result: done.value }, target)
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

  const browse = (table: SchemaTable): void => {
    const query = browseQuery(table, kind)
    if (text.trim() && text !== query) void run(query, add(query))
    else {
      setText(query)
      void run(query)
    }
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
                <span title={`${table.schema}.${table.name}`}>{table.name}</span>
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
          {pending && (
            <button
              className="button small"
              onClick={() => void window.devforge.requests.cancel(pending)}
            >
              Cancelar
            </button>
          )}
          <span className="hint">
            {action.busy
              ? 'Trabalhando…'
              : 'Ctrl+Enter roda. Selecione um trecho para rodar só ele.'}
          </span>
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
