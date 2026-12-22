import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react'
import type { DatabaseConnection } from '@shared/connections'
import type { QueryResult, SchemaTable } from '@shared/database'
import type { Result } from '@shared/types'
import { CodeEditor } from '../../components/CodeEditor'
import { Empty, ErrorBox } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { browseQuery, isDangerous } from '../../lib/sql'
import { ResultTable } from './ResultTable'

/** Consulta em andamento de cada conexão, para não se perder ao sair da tela. */
const queries = new Map<string, string>()

interface WorkbenchProps {
  projectId: string | null
  connection: DatabaseConnection
}

export function Workbench({ projectId, connection }: WorkbenchProps): React.JSX.Element {
  const { id, kind, readOnly } = connection
  const schema = useRemote(useCallback(() => window.devforge.database.schema(id), [id]))
  const [text, setTextState] = useState(() => queries.get(id) ?? '')
  const [request, setRequest] = useState('')
  const [result, setResult] = useState<QueryResult | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const action = useAction()
  const selection = useRef<() => string>(() => '')

  const setText = useCallback(
    (value: string): void => {
      queries.set(id, value)
      setTextState(value)
    },
    [id]
  )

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

  const run = async (query: string): Promise<void> => {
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
    setResult(null)
    const done = await cancellable((requestId) =>
      window.devforge.database.run(id, query, requestId)
    )
    if (!done) return
    setResult(done.value)
    if (done.value.affected !== null) void schema.reload()
  }

  const generate = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const done = await cancellable((requestId) =>
      window.devforge.ai.ask(
        { projectId, mode: 'sql', text: request, connectionId: id, history: [] },
        requestId
      )
    )
    if (done) setText(done.value.text)
  }

  const browse = (table: SchemaTable): void => {
    const query = browseQuery(table, kind)
    setText(query)
    void run(query)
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
        <div className="tables-list">
          {schema.error && <p className="hint pad">{schema.error}</p>}
          {schema.loading && !schema.data && <p className="hint pad">Carregando…</p>}
          {schema.data?.length === 0 && <p className="hint pad">Este banco está vazio.</p>}
          {schema.data?.map((table) => (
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
        {result && <ResultTable result={result} />}
        {!result && !action.error && !action.busy && text === '' && (
          <Empty title="Escreva uma consulta">
            Ou abra uma tabela ao lado e clique em &ldquo;Ver dados&rdquo;.
          </Empty>
        )}
      </div>
    </div>
  )
}
