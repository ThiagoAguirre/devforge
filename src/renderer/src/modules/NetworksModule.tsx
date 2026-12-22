import { useCallback } from 'react'
import { Empty, ErrorBox } from '../components/ui'
import { useRemote } from '../lib/remote'

export function NetworksModule({ projectId }: { projectId: string | null }): React.JSX.Element {
  const load = useCallback(() => window.devforge.docker.networks(projectId), [projectId])
  const { data, error } = useRemote(load, 5000)
  if (!data) return error ? <ErrorBox>{error}</ErrorBox> : <p className="hint">Carregando…</p>

  const used = data.filter((network) => network.containers.length > 0)
  const unused = data.filter((network) => network.containers.length === 0)

  return (
    <>
      <p className="hint">
        Containers na mesma rede se enxergam pelo nome do serviço. A porta à esquerda da seta é a do
        seu computador; a da direita, a de dentro do container.
      </p>
      <ErrorBox>{error}</ErrorBox>
      {used.length === 0 && (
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
        <p className="hint">Sem containers: {unused.map((network) => network.name).join(', ')}</p>
      )}
    </>
  )
}
