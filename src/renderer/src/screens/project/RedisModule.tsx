import { useState } from 'react'
import type { RedisEndpoint, KeyPage, KeyInfo } from '@shared/redis'
import { useAction } from '../../lib/remote'
import { ErrorBox } from '../../components/ui'

export function RedisModule(): React.JSX.Element {
  const [endpoint, setEndpoint] = useState<RedisEndpoint>({
    host: '127.0.0.1',
    port: 6379,
    tls: false,
    db: 0,
    user: '',
    password: ''
  })
  const [pattern, setPattern] = useState('*')
  const [page, setPage] = useState<KeyPage | null>(null)
  const [item, setItem] = useState<{ key: string; info: KeyInfo } | null>(null)
  const action = useAction()
  const reset = (): void => {
    setPage(null)
    setItem(null)
    action.clear()
  }
  const change = (part: Partial<RedisEndpoint>): void => {
    reset()
    setEndpoint({ ...endpoint, ...part })
  }
  const scan = async (cursor: string): Promise<void> => {
    setItem(null)
    const result = await action.run(window.devforge.redis.scan(endpoint, pattern, cursor))
    if (result) setPage(result.value)
  }
  const inspect = async (key: string): Promise<void> => {
    setItem(null)
    const result = await action.run(window.devforge.redis.inspect(endpoint, key))
    if (result) setItem({ key, info: result.value })
  }
  return (
    <>
      <p className="hint">
        Explore chaves por padrão, confira o tempo de expiração e visualize strings. Somente
        leitura. A senha fica nesta tela até desconectar ou sair.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void scan('0')
        }}
      >
        <fieldset disabled={action.busy} className="redis-config">
          <label>
            Servidor
            <input
              required
              value={endpoint.host}
              onChange={(e) => change({ host: e.target.value })}
            />
          </label>
          <label>
            Porta
            <input
              type="number"
              min={1}
              max={65535}
              required
              value={endpoint.port}
              onChange={(e) => change({ port: Number(e.target.value) })}
            />
          </label>
          <label>
            Banco
            <input
              type="number"
              min={0}
              max={65535}
              required
              value={endpoint.db}
              onChange={(e) => change({ db: Number(e.target.value) })}
            />
          </label>
          <label>
            Usuário
            <input
              autoComplete="off"
              placeholder="default"
              value={endpoint.user}
              onChange={(e) => change({ user: e.target.value })}
            />
          </label>
          <label>
            Senha
            <input
              type="password"
              autoComplete="off"
              value={endpoint.password}
              onChange={(e) => change({ password: e.target.value })}
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={endpoint.tls}
              onChange={(e) => change({ tls: e.target.checked })}
            />
            TLS
          </label>
          <div className="toolbar">
            <input
              className="grow"
              aria-label="Padrão das chaves"
              placeholder="Ex. sessao:*"
              maxLength={256}
              value={pattern}
              onChange={(e) => {
                reset()
                setPattern(e.target.value)
              }}
            />
            <button className="button primary small">
              {action.busy ? 'Consultando…' : page ? 'Atualizar' : 'Conectar e buscar'}
            </button>
            {(page || endpoint.password) && (
              <button
                type="button"
                className="button small"
                onClick={() => change({ password: '' })}
              >
                Desconectar
              </button>
            )}
          </div>
        </fieldset>
      </form>
      <ErrorBox>{action.error}</ErrorBox>
      {page && (
        <div className="grid redis-data">
          <section className="card">
            <div className="toolbar">
              <strong>
                {page.keys.length} {page.keys.length === 1 ? 'chave' : 'chaves'} nesta página
              </strong>
              {page.cursor !== '0' && (
                <button
                  className="button small"
                  disabled={action.busy}
                  onClick={() => scan(page.cursor)}
                >
                  Próxima página
                </button>
              )}
            </div>
            {page.omitted > 0 && <p>{page.omitted} chaves binárias ou longas omitidas.</p>}
            {page.keys.length === 0 && (
              <p>
                {page.cursor === '0'
                  ? 'Fim da busca.'
                  : 'Nenhuma correspondência nesta página. Continue a busca.'}
              </p>
            )}
            {page.keys.map((key) => (
              <button
                key={key}
                className="key-row"
                aria-pressed={item?.key === key}
                disabled={action.busy}
                onClick={() => inspect(key)}
              >
                {key || '(chave vazia)'}
              </button>
            ))}
          </section>
          <section className="card">
            {item ? (
              <>
                <h2>{item.key}</h2>
                <p>
                  {item.info.type} ·{' '}
                  {item.info.ttl === -2
                    ? 'Chave expirada ou removida'
                    : item.info.ttl === -1
                      ? 'Sem expiração'
                      : 'Expira em ' + item.info.ttl + ' s'}
                </p>
                {item.info.preview !== null && (
                  <>
                    <pre>{item.info.preview || '(string vazia)'}</pre>
                    {item.info.truncated && <p>Primeiros 4 KiB.</p>}
                  </>
                )}
              </>
            ) : (
              <p>Escolha uma chave para consultar o tipo e a expiração.</p>
            )}
          </section>
        </div>
      )}
    </>
  )
}
