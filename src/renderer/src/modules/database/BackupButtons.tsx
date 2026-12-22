import { useState } from 'react'
import type { DatabaseConnection } from '@shared/connections'
import { ErrorBox } from '../../components/ui'
import { useAction } from '../../lib/remote'

interface BackupButtonsProps {
  connection: DatabaseConnection
  onRestored: () => void
}

export function BackupButtons({ connection, onRestored }: BackupButtonsProps): React.JSX.Element {
  const api = window.devforge.database
  const [pending, setPending] = useState<{ id: string; label: string } | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const action = useAction()

  const run = async (kind: 'backup' | 'restore'): Promise<void> => {
    if (
      kind === 'restore' &&
      !window.confirm(
        `Restaurar um backup em "${connection.name}" troca as tabelas de ${connection.database} pelas do arquivo, e o que foi mudado depois do backup se perde. Use só arquivos em que você confia. Escolher o arquivo?`
      )
    ) {
      return
    }
    const id = crypto.randomUUID()
    setDone(null)
    setPending({ id, label: kind === 'backup' ? 'Fazendo o backup…' : 'Restaurando…' })
    const result = await action.run(api[kind](connection.id, id))
    setPending(null)
    if (!result?.value) return
    setDone(kind === 'backup' ? `Backup salvo em ${result.value}` : 'Backup restaurado.')
    if (kind === 'restore') onRestored()
  }

  return (
    <>
      <button className="button small" disabled={action.busy} onClick={() => void run('backup')}>
        Fazer backup
      </button>
      {!connection.readOnly && (
        <button className="button small" disabled={action.busy} onClick={() => void run('restore')}>
          Restaurar
        </button>
      )}
      {pending && (
        <>
          <span role="status">{pending.label}</span>
          <button
            className="text-button"
            onClick={() => void window.devforge.requests.cancel(pending.id)}
          >
            Cancelar
          </button>
        </>
      )}
      {done && (
        <span className="path" role="status">
          {done}
        </span>
      )}
      <ErrorBox>{action.error}</ErrorBox>
    </>
  )
}
