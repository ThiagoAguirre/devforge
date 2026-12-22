import { useCallback, useState } from 'react'
import { isDatabase, type Connection, type DatabaseConnection } from '@shared/connections'
import { ConnectionForm } from '../../components/ConnectionForm'
import { ErrorBox } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { Workbench } from './Workbench'

/** Bancos de um projeto. */
export function DatabaseModule({ projectId }: { projectId: string }): React.JSX.Element {
  const connections = useRemote(useCallback(() => window.devforge.connections.list(), []))
  const suggestion = useRemote(
    useCallback(() => window.devforge.database.suggest(projectId), [projectId])
  )
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [editing, setEditing] = useState<DatabaseConnection | 'new' | 'suggested' | null>(null)
  const [revision, setRevision] = useState(0)
  const action = useAction()

  const list = (connections.data ?? []).filter(isDatabase).filter((c) => c.projectId === projectId)
  const current = list.find((item) => item.id === chosenId) ?? list[0] ?? null

  const saved = async (connection: Connection): Promise<void> => {
    await connections.reload()
    setChosenId(connection.id)
    setRevision((value) => value + 1)
    setEditing(null)
  }

  const connectDetected = async (): Promise<void> => {
    if (!suggestion.data) return
    const { missing, ...fields } = suggestion.data
    if (missing.length > 0) return setEditing('suggested')
    const input = { ...fields, projectId }
    const result = await action.run(window.devforge.connections.save(input))
    if (result) await saved(result.value)
  }

  return (
    <>
      {current && (
        <div className="toolbar">
          <label className="inline-field">
            Conexão
            <select value={current.id} onChange={(event) => setChosenId(event.target.value)}>
              {list.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.readOnly ? ' (somente leitura)' : ''}
                </option>
              ))}
            </select>
          </label>
          <button className="button small" onClick={() => setEditing(current)}>
            Editar
          </button>
          <button className="button small" onClick={() => setEditing('new')}>
            Nova conexão
          </button>
        </div>
      )}
      <ErrorBox>{action.error ?? connections.error}</ErrorBox>
      {connections.data && !current && !suggestion.loading && (
        <div className="empty">
          <h2>{suggestion.data ? 'Encontrei o banco deste projeto' : 'Nenhuma conexão ainda'}</h2>
          <p>
            {suggestion.data
              ? `${suggestion.data.host}:${suggestion.data.port}, banco ${suggestion.data.database}. Os dados vieram do Docker Compose.`
              : 'Conecte um PostgreSQL, MySQL ou MongoDB para ver as tabelas e rodar consultas.'}
          </p>
          <div className="row">
            {suggestion.data && (
              <button className="button accent" disabled={action.busy} onClick={connectDetected}>
                Conectar
              </button>
            )}
            <button className="button" onClick={() => setEditing('new')}>
              {suggestion.data ? 'Usar outros dados' : 'Nova conexão'}
            </button>
          </div>
        </div>
      )}
      {current && (
        <Workbench key={`${current.id}:${revision}`} projectId={projectId} connection={current} />
      )}
      {editing && (
        <ConnectionForm
          projectId={projectId}
          connection={typeof editing === 'string' ? null : editing}
          suggestion={editing === 'suggested' ? (suggestion.data ?? undefined) : undefined}
          onSaved={saved}
          onRemoved={() => {
            setEditing(null)
            void connections.reload()
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}
