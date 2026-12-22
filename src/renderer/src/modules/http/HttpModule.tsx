import { useCallback, useEffect, useRef, useState } from 'react'
import {
  HTTP_BODIES,
  HTTP_METHODS,
  type HttpBody,
  type HttpCollection,
  type HttpMethod,
  type HttpRequest,
  type HttpResponse,
  type SavedHttpCollection
} from '@shared/http'
import { Icon } from '../../components/Icon'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { parseCurl, toCurl } from '../../lib/curl'
import { useAction, useRemote } from '../../lib/remote'
import { matches } from '../../lib/search'
import { Pairs } from './Pairs'
import { ResponseView } from './ResponseView'

const SAVE_DELAY_MS = 500

const blank = (): HttpRequest => ({
  id: crypto.randomUUID(),
  name: '',
  method: 'GET',
  url: '',
  headers: [],
  bodyType: 'none',
  body: ''
})

const titleOf = ({ name, url }: HttpRequest): string => name || url || 'Nova requisição'

export function HttpModule({ projectId }: { projectId: string | null }): React.JSX.Element {
  const { data, error } = useRemote(
    useCallback(() => window.devforge.http.collection(projectId), [projectId])
  )
  if (error) return <ErrorBox>{error}</ErrorBox>
  if (!data) return <p className="hint">Carregando…</p>
  return <Client projectId={projectId} initial={data} />
}

interface ClientProps {
  projectId: string | null
  initial: SavedHttpCollection
}

function Client({ projectId, initial }: ClientProps): React.JSX.Element {
  const [collection, setCollection] = useState<HttpCollection>({
    requests: initial.requests.length > 0 ? initial.requests : [blank()],
    variables: initial.variables
  })
  const [active, setActive] = useState(collection.requests[0].id)
  const [search, setSearch] = useState('')
  const [saveError, setSaveError] = useState<string | null>(null)
  const pending = useRef<HttpCollection | null>(null)

  const flush = useCallback(async (): Promise<void> => {
    const next = pending.current
    if (!next) return
    pending.current = null
    const result = await window.devforge.http.save(projectId, next)
    setSaveError(result.ok ? null : result.error)
  }, [projectId])

  // Espera a pessoa parar de digitar; ao sair da tela, salva o que faltou
  useEffect(() => {
    const timer = setTimeout(flush, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [collection, flush])
  useEffect(() => () => void flush(), [flush])

  const change = (next: HttpCollection): void => {
    pending.current = next
    setCollection(next)
  }

  const { requests, variables } = collection
  const request = requests.find((item) => item.id === active) ?? requests[0]

  const update = (part: Partial<HttpRequest>): void =>
    change({
      variables,
      requests: requests.map((item) => (item.id === request.id ? { ...item, ...part } : item))
    })

  const add = (item: HttpRequest): void => {
    change({ variables, requests: [...requests, item] })
    setActive(item.id)
  }

  const remove = (): void => {
    if (request.url && !window.confirm(`Excluir a requisição "${titleOf(request)}"?`)) return
    const rest = requests.filter((item) => item.id !== request.id)
    const next = rest.length > 0 ? rest : [blank()]
    change({ variables, requests: next })
    setActive(next[0].id)
  }

  return (
    <>
      <ErrorBox>{saveError}</ErrorBox>
      {!initial.saved && (
        <p className="notice">
          Este computador não tem um cofre de senhas, então as requisições valem só até fechar o
          app.
        </p>
      )}
      <div className="split">
        <div className="stack">
          <button className="button small" onClick={() => add(blank())}>
            <Icon name="plus" size={16} /> Nova requisição
          </button>
          {requests.length > 5 && (
            <label className="field">
              <input
                type="search"
                aria-label="Buscar requisições"
                placeholder="Buscar"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          )}
          <ul className="menu" aria-label="Requisições">
            {requests
              .filter((item) => matches(search, item.name, item.url, item.method))
              .map((item) => (
                <li key={item.id}>
                  <button
                    className="http-item"
                    aria-current={item.id === request.id}
                    title={item.url}
                    onClick={() => setActive(item.id)}
                  >
                    <small>{item.method}</small>
                    <span>{titleOf(item)}</span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
        <Request
          key={request.id}
          request={request}
          collection={collection}
          update={update}
          onVariables={(next) => change({ requests, variables: next })}
          onDuplicate={() =>
            add({
              ...request,
              id: crypto.randomUUID(),
              name: `${titleOf(request)} (cópia)`.slice(-120)
            })
          }
          onRemove={remove}
        />
      </div>
    </>
  )
}

/** Última resposta de cada requisição, para não se perder ao trocar de tela. */
const responses = new Map<string, HttpResponse>()

interface RequestProps {
  request: HttpRequest
  collection: HttpCollection
  update: (part: Partial<HttpRequest>) => void
  onVariables: (variables: HttpCollection['variables']) => void
  onDuplicate: () => void
  onRemove: () => void
}

type Section = 'headers' | 'body' | 'variables'

function Request(props: RequestProps): React.JSX.Element {
  const { request, collection, update, onVariables, onDuplicate, onRemove } = props
  const { variables } = collection
  const api = window.devforge
  const [section, setSection] = useState<Section>(request.bodyType === 'none' ? 'headers' : 'body')
  const [response, setResponse] = useState(() => responses.get(request.id) ?? null)
  const [sending, setSending] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()
  const noBody = request.method === 'GET' || request.method === 'HEAD'

  const send = async (): Promise<void> => {
    if (sending) return
    const id = crypto.randomUUID()
    setNotice(null)
    setSending(id)
    const result = await action.run(api.http.send(request, variables, id))
    setSending(null)
    if (!result) return
    responses.set(request.id, result.value)
    setResponse(result.value)
  }

  /** Um comando curl colado no endereço vira a requisição inteira. */
  const setUrl = (text: string): void => {
    const curl = /^\s*curl(\.exe)?\s/.test(text) ? parseCurl(text) : null
    if (!curl) return update({ url: text })
    update(curl)
    setSection(curl.bodyType === 'none' ? 'headers' : 'body')
    setNotice('Comando curl importado.')
  }

  const formatJson = (): void => {
    try {
      update({ body: JSON.stringify(JSON.parse(request.body), null, 2) })
      setNotice(null)
    } catch {
      setNotice('O corpo ainda não é um JSON válido.')
    }
  }

  return (
    <div
      className="stack http"
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') void send()
      }}
    >
      <div className="toolbar">
        <input
          className="grow"
          aria-label="Nome da requisição"
          placeholder="Nome (opcional)"
          maxLength={120}
          value={request.name}
          onChange={(event) => update({ name: event.target.value })}
        />
        <button
          className="text-button"
          onClick={() => {
            void navigator.clipboard.writeText(toCurl(request))
            setNotice('Comando curl copiado. As variáveis vão pelo nome, sem o valor.')
          }}
        >
          Copiar como curl
        </button>
        <button className="text-button" onClick={onDuplicate}>
          Duplicar
        </button>
        <button className="text-button" onClick={onRemove}>
          Excluir
        </button>
      </div>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault()
          void send()
        }}
      >
        <select
          aria-label="Método"
          value={request.method}
          onChange={(event) => update({ method: event.target.value as HttpMethod })}
        >
          {HTTP_METHODS.map((method) => (
            <option key={method}>{method}</option>
          ))}
        </select>
        <input
          className="grow"
          aria-label="Endereço"
          placeholder="http://localhost:3000/pedidos ou um comando curl"
          spellCheck={false}
          value={request.url}
          onChange={(event) => setUrl(event.target.value)}
          onPaste={(event) => {
            // Um campo de uma linha juntaria as linhas do comando; lê antes disso
            const text = event.clipboardData.getData('text')
            if (!/^\s*curl(\.exe)?\s/.test(text)) return
            event.preventDefault()
            setUrl(text)
          }}
        />
        {sending ? (
          <button
            key="cancel"
            type="button"
            className="button small"
            onClick={() => void api.requests.cancel(sending)}
          >
            Cancelar
          </button>
        ) : (
          <button key="send" className="button small primary" disabled={!request.url.trim()}>
            Enviar
          </button>
        )}
      </form>
      <ErrorBox>{action.error}</ErrorBox>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <Tabs<Section>
        label="Requisição"
        active={section}
        onSelect={setSection}
        tabs={[
          { id: 'headers', label: `Cabeçalhos (${request.headers.length})` },
          { id: 'body', label: 'Corpo' },
          { id: 'variables', label: `Variáveis (${variables.length})` }
        ]}
      />
      {section === 'headers' && (
        <Pairs
          label="Cabeçalho"
          value={request.headers}
          onChange={(headers) => update({ headers })}
        />
      )}
      {section === 'variables' && (
        <>
          <p className="hint">
            Valem para todas as requisições desta lista. Use {'{{nome}}'} no endereço, nos
            cabeçalhos ou no corpo.
          </p>
          <Pairs label="Variável" value={variables} onChange={onVariables} />
        </>
      )}
      {section === 'body' && (
        <>
          <div className="toolbar">
            <select
              aria-label="Tipo do corpo"
              value={request.bodyType}
              onChange={(event) => update({ bodyType: event.target.value as HttpBody })}
            >
              {HTTP_BODIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            {request.bodyType === 'json' && (
              <button className="text-button" onClick={formatJson}>
                Formatar
              </button>
            )}
            {noBody && request.bodyType !== 'none' && (
              <span className="hint">{request.method} não envia corpo.</span>
            )}
          </div>
          {request.bodyType !== 'none' && (
            <label className="field">
              <textarea
                aria-label="Corpo"
                rows={8}
                spellCheck={false}
                placeholder={request.bodyType === 'form' ? 'nome=Ana&idade=30' : ''}
                value={request.body}
                onChange={(event) => update({ body: event.target.value })}
              />
            </label>
          )}
        </>
      )}
      {response ? (
        <ResponseView response={response} />
      ) : (
        <Empty title="A resposta aparece aqui">Ctrl+Enter também envia.</Empty>
      )}
    </div>
  )
}
