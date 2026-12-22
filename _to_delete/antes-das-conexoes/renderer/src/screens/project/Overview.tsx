import type { ProjectOverview, ServiceState } from '@shared/types'

const STATE_LABEL: Record<ServiceState, string> = {
  running: 'Rodando',
  stopped: 'Parado',
  unknown: 'Estado desconhecido'
}

interface OverviewProps {
  overview: ProjectOverview
  onSql: () => void
  onArchitecture: () => void
  onAgent: () => void
  onReveal: () => void
  onComposeUp: () => void
}

export function Overview(props: OverviewProps): React.JSX.Element {
  const { database, docker, architecture, environments, stacks, folderExists } = props.overview
  const running = docker.services.filter((service) => service.state === 'running').length

  if (!folderExists) {
    return (
      <p className="error" role="alert">
        A pasta deste projeto não existe mais. Ela foi movida, renomeada ou apagada.
      </p>
    )
  }

  return (
    <>
      <section className="row" aria-label="Atalhos">
        {docker.composeFile && (
          <button className="button accent" onClick={props.onComposeUp}>
            Subir ambiente
          </button>
        )}
        <button className="button" onClick={props.onAgent}>
          Abrir agente
        </button>
        <button className="button" onClick={props.onSql}>
          Bancos de dados
        </button>
        <button className="button" onClick={props.onArchitecture}>
          Ver arquitetura
        </button>
        <button className="button" onClick={props.onReveal}>
          Ver pasta
        </button>
      </section>

      <section className="grid" aria-label="Serviços do projeto">
        <article className="card">
          <div className="status">
            {database && <span className={`dot ${database.state}`} />}
            {database ? STATE_LABEL[database.state] : 'Banco'}
          </div>
          <h2>{database ? `Banco · ${database.label}` : 'Nenhum banco encontrado'}</h2>
          <p>
            {database
              ? database.port
                ? `Porta ${database.port}`
                : 'Sem porta publicada'
              : 'Procurei no arquivo do Docker Compose'}
          </p>
        </article>

        <article className="card">
          <div className="status">
            {docker.composeFile &&
              (docker.problem ?? `${running} de ${docker.services.length} rodando`)}
            {!docker.composeFile && 'Docker'}
          </div>
          <h2>{docker.composeFile ? 'Docker' : 'Sem Docker Compose'}</h2>
          {docker.services.length > 0 && (
            <ul className="services">
              {docker.services.map((service) => (
                <li key={service.name} className={service.state}>
                  <span>{service.name}</span>
                  <span>
                    {service.state === 'running' && service.ports.length > 0
                      ? service.ports.map((port) => `:${port}`).join(' ')
                      : STATE_LABEL[service.state]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="card">
          <div className="status">Arquitetura</div>
          <h2>{architecture?.label ?? 'Não identificada'}</h2>
          <p>
            {architecture?.detail ?? 'A estrutura de pastas não segue um padrão que eu conheço'}
          </p>
          {stacks.length > 0 && (
            <div className="tags">
              {stacks.map((stack) => (
                <span key={stack}>{stack}</span>
              ))}
            </div>
          )}
        </article>

        <article className="card">
          <div className="status">Ambientes</div>
          {environments.length > 0 ? (
            <div className="tags">
              {environments.map((environment) => (
                <span key={environment.name} title={environment.file}>
                  {environment.name}
                </span>
              ))}
            </div>
          ) : (
            <>
              <h2>Nenhum ambiente</h2>
              <p>Crie arquivos como .env.dev e .env.production</p>
            </>
          )}
        </article>
      </section>
    </>
  )
}
