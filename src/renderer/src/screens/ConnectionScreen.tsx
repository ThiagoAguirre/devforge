import { useCallback, useState } from 'react'
import { ConnectionForm } from '../components/ConnectionForm'
import { Sidebar } from '../components/Sidebar'
import { ErrorBox } from '../components/ui'
import { describe, iconOf, kindLabelOf } from '../lib/connections'
import { useRemote } from '../lib/remote'
import { AwsAccount } from '../modules/AwsModule'
import { Workbench } from '../modules/database/Workbench'
import { KafkaModule } from '../modules/kafka/KafkaModule'

interface ConnectionScreenProps {
  connectionId: string
  onOpen: (connectionId: string) => void
  onBack: () => void
}

/** Uma conexão aberta. A barra lateral troca entre as conexões salvas. */
export function ConnectionScreen(props: ConnectionScreenProps): React.JSX.Element {
  const { connectionId, onOpen, onBack } = props
  const { data, error, reload } = useRemote(
    useCallback(() => window.devforge.connections.list(), [])
  )
  const [editing, setEditing] = useState(false)
  const [revision, setRevision] = useState(0)
  const connection = data?.find((item) => item.id === connectionId)

  return (
    <div className="app">
      <Sidebar
        label="Conexões"
        active={connectionId}
        onLogo={onBack}
        items={(data ?? []).map((item) => ({
          id: item.id,
          label: item.name,
          icon: iconOf(item),
          onSelect: () => onOpen(item.id)
        }))}
      />
      <main className={`project ${connection?.kind === 'aws' ? '' : 'wide'}`}>
        <ErrorBox>{error ?? (data && !connection && 'Essa conexão não existe mais.')}</ErrorBox>
        {connection && (
          <>
            <header className="with-action">
              <div>
                <div className="eyebrow">{kindLabelOf(connection)}</div>
                <h1>{connection.name}</h1>
                <div className="path">{describe(connection)}</div>
              </div>
              <button className="button small" onClick={() => setEditing(true)}>
                Editar
              </button>
            </header>
            <div className="module" key={revision}>
              {connection.kind === 'kafka' && (
                <KafkaModule projectId={null} brokers={connection.brokers} />
              )}
              {connection.kind === 'aws' && <AwsAccount settings={connection} projectId={null} />}
              {connection.kind !== 'kafka' && connection.kind !== 'aws' && (
                <Workbench projectId={connection.projectId} connection={connection} />
              )}
            </div>
            {editing && (
              <ConnectionForm
                projectId={connection.projectId}
                connection={connection}
                onSaved={async () => {
                  await reload()
                  setRevision((value) => value + 1)
                  setEditing(false)
                }}
                onRemoved={onBack}
                onClose={() => setEditing(false)}
              />
            )}
          </>
        )}
      </main>
    </div>
  )
}
