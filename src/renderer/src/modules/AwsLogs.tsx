import { useCallback, useState } from 'react'
import type { AwsSettings } from '@shared/aws'
import { useRemote } from '../lib/remote'

interface AwsLogsProps {
  settings: AwsSettings
  group: string
  onClose: () => void
}

/** Última hora de um grupo do CloudWatch. A busca acontece na AWS, não só no que já veio. */
export function AwsLogs({ settings, group, onClose }: AwsLogsProps): React.JSX.Element {
  const { profile, region } = settings
  const [typed, setTyped] = useState('')
  const [filter, setFilter] = useState('')
  const { data, error, loading, reload } = useRemote(
    useCallback(
      () => window.devforge.aws.logs({ profile, region }, group, filter),
      [profile, region, group, filter]
    )
  )
  const text = data
    ?.map((line) => `${new Date(line.time).toLocaleTimeString('pt-BR')}  ${line.text}`)
    .join('\n')

  return (
    <section className="panel logs" aria-label={`Logs de ${group}`}>
      <form
        className="panel-title"
        onSubmit={(event) => {
          event.preventDefault()
          if (typed === filter) void reload()
          else setFilter(typed)
        }}
      >
        <span>{group}</span>
        <input
          type="search"
          className="schema-search"
          placeholder="Buscar texto"
          aria-label="Buscar nos logs"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button className="text-button" disabled={loading}>
          {typed === filter ? 'Atualizar' : 'Buscar'}
        </button>
        <button type="button" className="text-button end" onClick={onClose}>
          Fechar
        </button>
      </form>
      <pre tabIndex={0}>
        {error ?? (loading ? 'Carregando…' : text || 'Nenhuma linha na última hora.')}
      </pre>
    </section>
  )
}
