import { useMemo, useState } from 'react'
import type { HttpResponse } from '@shared/http'
import { Tabs } from '../../components/ui'

const size = (bytes: number): string =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 ** 2
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1024 ** 2).toFixed(1)} MB`

function pretty(response: HttpResponse): string {
  const { body } = response
  if (body === null) return 'O conteúdo não é texto, então não aparece aqui.'
  if (!body) return 'A resposta veio sem corpo.'
  if (!/^\s*[[{]/.test(body)) return body
  try {
    return JSON.stringify(JSON.parse(body), null, 2)
  } catch {
    return body
  }
}

export function ResponseView({ response }: { response: HttpResponse }): React.JSX.Element {
  const [tab, setTab] = useState<'body' | 'headers'>('body')
  const text = useMemo(() => pretty(response), [response])
  const { status, statusText, durationMs, bytes, headers, truncated, url } = response
  return (
    <section className="panel logs" aria-label="Resposta">
      <div className="panel-title">
        <span className={status < 400 ? 'http-ok' : 'http-bad'} title={url}>
          {status} {statusText}
        </span>
        <span className="hint">
          {durationMs} ms · {size(bytes)}
          {truncated && ' · mostrando só o começo'}
        </span>
        <Tabs
          label="Resposta"
          active={tab}
          onSelect={setTab}
          tabs={[
            { id: 'body', label: 'Corpo' },
            { id: 'headers', label: `Cabeçalhos (${headers.length})` }
          ]}
        />
        <button
          className="text-button end"
          onClick={() => void navigator.clipboard.writeText(response.body ?? '')}
        >
          Copiar
        </button>
      </div>
      <pre tabIndex={0}>
        {tab === 'body' ? text : headers.map((item) => `${item.name}: ${item.value}`).join('\n')}
      </pre>
    </section>
  )
}
