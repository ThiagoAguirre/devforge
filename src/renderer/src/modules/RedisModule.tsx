import { useCallback, useState } from 'react'
import type { RedisEndpoint, RedisProfile, KeyPage, KeyInfo } from '@shared/redis'
import { useAction, useRemote } from '../lib/remote'
import { ErrorBox } from '../components/ui'

export function RedisModule({ projectId }: { projectId: string | null }): React.JSX.Element {
  const [endpoint, setEndpoint] = useState<RedisEndpoint>({
    host: '127.0.0.1',
    port: 6379,
    tls: false,
    db: 0,
    user: '',
    password: ''
  })
  const saved = useRemote(useCallback(() => window.devforge.redis.profiles(projectId), [projectId]))
  const [name, setName] = useState('')
  const [history, setHistory] = useState<string[]>([])
  const [currentCursor, setCurrentCursor] = useState('0')
  const [notice, setNotice] = useState('')
  const [pattern, setPattern] = useState('*')
  const [page, setPage] = useState<KeyPage | null>(null)
  const [item, setItem] = useState<{ key: string; info: KeyInfo } | null>(null)
  const action = useAction()
  const reset = (): void => {
    setNotice('')
    setHistory([])
    setCurrentCursor('0')
    setPage(null)
    setItem(null)
    action.clear()
  }
  const change = (part: Partial<RedisEndpoint>): void => {
    reset()
    setEndpoint({ ...endpoint, ...part })
  }
  const store = async (remove = false): Promise<void> => {
    const title = name.trim()
    if (!title || !saved.data) return
    const exists = saved.data.some((item) => item.name === title)
    if (
      exists &&
      !window.confirm((remove ? 'Excluir o perfil ' : 'Atualizar o perfil ') + title + '?')
    )
      return
    const list = saved.data.filter((item) => item.name !== title)
    if (!remove) {
      const { host, port, user, db, tls } = endpoint
      list.push({ name: title, host, port, user, db, tls })
    }
    const result = await action.run(window.devforge.redis.saveProfiles(projectId, list))
    if (result) {
      await saved.reload()
      setNotice(remove ? 'Perfil removido.' : 'Perfil salvo sem senha.')
      if (remove) setName('')
    }
  }
  const choose = (profile?: RedisProfile): void => {
    if (!profile) return
    const { name, ...fields } = profile
    change({ ...fields, password: '' })
    setName(name)
  }
  const scan = async (
    cursor: string,
    direction: 'next' | 'back' | 'reset' = 'reset'
  ): Promise<void> => {
    setItem(null)
    const result = await action.run(window.devforge.redis.scan(endpoint, pattern, cursor))
    if (result) {
      setPage(result.value)
      setHistory((old) =>
        direction === 'next'
          ? [...old, currentCursor]
          : direction === 'back'
            ? old.slice(0, -1)
            : []
      )
      setCurrentCursor(cursor)
    }
  }
  const inspect = async (key: string): Promise<void> => {
    setItem(null)
    const result = await action.run(window.devforge.redis.inspect(endpoint, key))
    if (result) setItem({ key, info: result.value })
  }
  return (
    <>
      <p className="hint">
        Explore strings, listas, hashes, conjuntos e conjuntos ordenados. Somente leitura. A senha
        não é salva.
      </p>
      <div className="toolbar">
        <select
          disabled={action.busy}
          aria-label="Perfis Redis"
          value=""
          onChange={(e) => choose(saved.data?.find((p) => p.name === e.target.value))}
        >
          <option value="">Carregar perfil…</option>
          {saved.data?.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} · {p.host}:{p.port}/{p.db}
            </option>
          ))}
        </select>
        <input
          aria-label="Nome do perfil Redis"
          placeholder="Nome do perfil"
          maxLength={64}
          value={name}
          disabled={action.busy}
          onChange={(e) => {
            setName(e.target.value)
            setNotice('')
          }}
        />
        <button
          className="button small"
          disabled={!saved.data || !name.trim() || action.busy || saved.loading}
          onClick={() => store()}
        >
          Salvar perfil
        </button>
        {saved.data?.some((p) => p.name === name.trim()) && (
          <button className="text-button" disabled={action.busy} onClick={() => store(true)}>
            Remover perfil
          </button>
        )}
        <span role="status" className="hint">
          {notice}
        </span>
      </div>
      <ErrorBox>{saved.error}</ErrorBox>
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
              {history.length > 0 && (
                <button
                  className="button small"
                  disabled={action.busy}
                  onClick={() => scan(history[history.length - 1], 'back')}
                >
                  Anterior
                </button>
              )}
              {page.cursor !== '0' && (
                <button
                  className="button small"
                  disabled={action.busy}
                  onClick={() => scan(page.cursor, 'next')}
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
                    <pre>
                      {item.info.preview ||
                        (item.info.type === 'string' ? '(string vazia)' : '(sem itens na amostra)')}
                    </pre>
                    {item.info.truncated && (
                      <p>
                        {item.info.type === 'string'
                          ? 'Primeiros 4 KiB.'
                          : 'Amostra parcial de até 30 itens.'}
                      </p>
                    )}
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
