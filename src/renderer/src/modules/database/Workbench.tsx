import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { DatabaseConnection } from '@shared/connections'
import type { QueryResult, SchemaTable } from '@shared/database'
import type { Result } from '@shared/types'
import { CodeEditor } from '../../components/CodeEditor'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { browseQuery, isDangerous } from '../../lib/sql'
import { countEdits, NO_EDITS, toChanges } from '../../lib/row-edits'
import { BackupButtons } from './BackupButtons'
import { Favorites } from './Favorites'
import { ResultTable } from './ResultTable'
import { SchemaDiagram } from './SchemaDiagram'

/** Consulta em andamento de cada conexão, para não se perder ao sair da tela. */
const queries = new Map<string, { drafts: string[]; active: number }>()

interface WorkbenchProps {
  projectId: string | null
  connection: DatabaseConnection
}

export function Workbench({ projectId, connection }: WorkbenchProps): React.JSX.Element {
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
  const [session] = useState(() => queries.get(id) ?? { drafts: [''], active: 0 })
  const next = useRef(session.drafts.length + 1)
  const [tabs, setTabs] = useState<Tab[]>(() =>
    session.drafts.map((text, index) => ({ id: index + 1, text, result: null }))
  )
  const [active, setActive] = useState(session.active + 1)
  useEffect(() => {
    queries.set(id, {
      drafts: tabs.map((tab) => tab.text),
      active: tabs.findIndex((tab) => tab.id === active)
    })
  }, [id, tabs, active])
  const { text, result, page, more } = tabs.find((tab) => tab.id === active)!
  const update = (patch: Partial<Tab>, target = active): void =>
    setTabs((list) => list.map((tab) => (tab.id === target ? { ...tab, ...patch } : tab)))
  const setText = (value: string): void => update({ text: value, page: undefined })
  const add = (value = ''): number => {
    setEdits(NO_EDITS)
    const id = next.current++
    setTabs((list) => [...list, { id, text: value, result: null }])
    setActive(id)
    action.clear()
    return id
  }
  const close = (tab: Tab): void => {
    if (tab.text.trim() && !window.confirm('Fechar a consulta ' + tab.id + ' e descartar o texto?'))
      return
    if (active === tab.id) {
      if (!canLeave()) return
      setEdits(NO_EDITS)
    }
    const rest = tabs.filter((t) => t.id !== tab.id)
    setTabs(rest)
    if (active === tab.id) setActive(rest[rest.length - 1].id)
    action.clear()
  }
  const [request, setRequest] = useState('')
  const [view, setView] = useState<'query' | 'diagram'>('query')
  const [edits, setEdits] = useState(NO_EDITS)
  const editable = kind !== 'mongo' && !readOnly && page?.table.type === 'table' && result

  /** Trocar de resultado perde o que ainda não foi salvo na tabela. */
  const canLeave = (): boolean =>
    countEdits(edits) === 0 ||
    window.confirm('Descartar as alterações que você ainda não salvou nesta tabela?')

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
    if (action.busy || !canLeave()) return
    if (
      kind !== 'mongo' &&
      !readOnly &&
      isDangerous(query, kind) &&
      !window.confirm(
        `Este comando pode apagar ou alterar a tabela inteira em "${connection.name}". Rodar mesmo assim?`
      )
    ) {
      return
    }
    setEdits(NO_EDITS)
    await load(query, target, navigation ?? (query === text ? page : undefined))
  }

  const load = async (query: string, target: number, paging?: Page): Promise<void> => {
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

  const saveEdits = async (): Promise<void> => {
    if (!page || !result) return
    const changes = toChanges(edits, page.table, result.columns, result.rows)
    const { schema: name, name: table } = page.table
    const done = await action.run(
      window.devforge.database.applyChanges(id, { schema: name, name: table }, changes)
    )
    if (!done) return
    setEdits(NO_EDITS)
    await load(text, active, page)
  }

  const generate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const done = await cancellable((requestId) =>
      window.devforge.ai.ask(
        { projectId, mode: 'sql', text: request, connectionId: id, history: [] },
        requestId
      )
    )
    if (done) {
      if (text.trim()) add(done.value.text)
      else setText(done.value.text)
    }
  }

  const browse = (table: SchemaTable, index = 0, replace = false): void => {
    if (!canLeave()) return
    setEdits(NO_EDITS)
    const query = browseQuery(table, kind, index)
    const target = !replace && text.trim() && text !== query ? add(query) : active
    update({ text: query }, target)
    void load(query, target, kind === 'mongo' ? undefined : { table, index })
  }
  return (
    <>
      <div className="toolbar">
        {kind !== 'mongo' && (
          <Tabs
            label="Banco"
            active={view}
            onSelect={setView}
            tabs={[
              { id: 'query', label: 'Dados e consultas' },
              { id: 'diagram', label: 'Diagrama das tabelas' }
            ]}
          />
        )}
        <BackupButtons connection={connection} onRestored={() => void schema.reload()} />
      </div>
      {view === 'diagram' &&
        (schema.data ? (
          <SchemaDiagram tables={schema.data} />
        ) : (
          <p className="hint">{schema.error ?? 'Carregando…'}</p>
        ))}
      <div className="workbench" hidden={view === 'diagram'}>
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
                <button
                  className="text-button"
                  disabled={action.busy}
                  onClick={() => browse(table)}
                >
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
                    if (tab.id === active || !canLeave()) return
                    setEdits(NO_EDITS)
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
            <button
              aria-label="Nova consulta"
              disabled={action.busy}
              onClick={() => canLeave() && add()}
            >
              ＋
            </button>
          </div>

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
            <Favorites
              connectionId={id}
              text={text}
              onOpen={(query) => {
                if (!text.trim()) setText(query)
                else if (canLeave()) add(query)
              }}
            />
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
          {result && (
            <ResultTable
              key={active}
              result={result}
              editing={
                editable && page
                  ? {
                      table: page.table,
                      edits,
                      busy: action.busy,
                      onChange: setEdits,
                      onSave: () => void saveEdits()
                    }
                  : undefined
              }
            />
          )}
          {!result && !action.error && !action.busy && text === '' && (
            <Empty title="Escreva uma consulta">
              Ou abra uma tabela ao lado e clique em &ldquo;Ver dados&rdquo;.
            </Empty>
          )}
        </div>
      </div>
    </>
  )
}
