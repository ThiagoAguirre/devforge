import { matches } from '../lib/search'
import { useCallback, useState } from 'react'
import { Empty, ErrorBox } from '../components/ui'
import { useRemote } from '../lib/remote'

export function NetworksModule({
  projectId,
  remove
}: {
  projectId: string | null
  remove?: (name: string) => void
}): React.JSX.Element {
  const [q, setQ] = useState('')
  const load = useCallback(() => window.devforge.docker.networks(projectId), [projectId])
  const { data, error } = useRemote(load, 5000)
  if (!data) return error ? <ErrorBox>{error}</ErrorBox> : <p className="hint">Carregando…</p>

  const filtered = data.filter((n) =>
    matches(q, n.name, n.driver, n.subnet, ...n.containers.flatMap((c) => [c.name, c.ip, c.ports]))
  )
  const used = filtered.filter((network) => network.containers.length > 0)
  const unused = filtered.filter((network) => network.containers.length === 0)

  return (
    <>
      <p className="hint">
        Containers na mesma rede se enxergam pelo nome do serviço. A porta à esquerda da seta é a do
        seu computador; a da direita, a de dentro do container.
      </p>
      <input
        className="tool-filter"
        type="search"
        aria-label="Filtrar redes"
        placeholder="Rede, container, IP ou porta"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q && !filtered.length && <p className="hint">Nenhuma rede encontrada.</p>}
      <ErrorBox>{error}</ErrorBox>
      {!q && used.length === 0 && (
        <Empty title="Nenhuma rede em uso">Suba o ambiente para ver quem fala com quem.</Empty>
      )}
      {used.map((network) => (
        <section key={network.id} className="network" aria-label={`Rede ${network.name}`}>
          <h2>{network.name}</h2>
          <p className="path">
            {[network.driver, network.subnet, network.internal && 'sem acesso à internet']
              .filter(Boolean)
              .join(' · ')}
          </p>
          <ul>
            {network.containers.map((container) => (
              <li key={container.name} className={container.inProject ? 'own' : ''}>
                <strong>{container.name}</strong>
                <span className="path">{container.ip || 'sem IP próprio'}</span>
                <span className="path">{container.ports || 'sem porta no computador'}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {unused.length > 0 && (
        <ul className="list">
          {unused.map((n) => (
            <li key={n.id}>
              <span className="grow">
                {n.name} · {n.driver} · sem containers
              </span>
              {remove && !['bridge', 'host', 'none'].includes(n.name) && (
                <button className="text-button" onClick={() => remove(n.name)}>
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
