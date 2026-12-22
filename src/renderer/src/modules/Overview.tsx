import type { ProjectOverview, RunCommand, ServiceState } from '@shared/types'

const STATE_LABEL: Record<ServiceState, string> = {
  running: 'Rodando',
  stopped: 'Parado',
  unknown: 'Estado desconhecido'
}

interface OverviewProps {
  overview: ProjectOverview
  onSql: () => void
  onArchitecture: () => void
  onEnvironments: () => void
  onRun: (command: RunCommand) => void
  onReveal: () => void
  onChangeFolder: () => void
}

export function Overview(props: OverviewProps): React.JSX.Element {
  const { database, docker, architecture, environments, stacks, folderExists, runCommands } =
    props.overview
  const running = docker.services.filter((service) => service.state === 'running').length

  if (!folderExists) {
    return (
      <div className="empty">
        <h2>Não encontrei a pasta deste projeto</h2>
        <p>Ela foi movida, renomeada ou apagada.</p>
        <button className="button accent" onClick={props.onChangeFolder}>
          Escolher a pasta
        </button>
      </div>
    )
  }

  return (
    <>
      <section aria-label="Como rodar">
        <h2>Como rodar</h2>
        {runCommands.length === 0 && (
          <p className="hint">
            Não reconheci como este projeto roda. Procurei Docker Compose, scripts do package.json,
            Laravel, CakePHP, Django, Spring Boot e Go.
          </p>
        )}
        <ul className="list">
          {runCommands.map((command) => (
            <li key={command.id}>
              <div className="grow">
                <strong>{command.label}</strong>
                <span className="path">{command.command}</span>
              </div>
              <button
                className={`button small ${command.id === 'compose' ? 'accent' : ''}`}
                aria-label={`Rodar ${command.label}`}
                onClick={() => props.onRun(command)}
              >
                {command.id === 'compose' ? 'Subir ambiente' : 'Rodar'}
              </button>
            </li>
          ))}
        </ul>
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
                    {service.state === 'stopped'
                      ? 'parado'
                      : service.ports.map((port) => `:${port}`).join(' ')}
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
              <button className="text-button" onClick={props.onEnvironments}>
                Comparar variáveis
              </button>
            </div>
          ) : (
            <>
              <h2>Nenhum ambiente</h2>
              <p>Crie arquivos como .env.dev e .env.production</p>
            </>
          )}
        </article>
      </section>

      <section className="row" aria-label="Atalhos">
        <button className="button" onClick={props.onSql}>
          Abrir editor SQL
        </button>
        <button className="button" onClick={props.onArchitecture}>
          Ver arquitetura
        </button>
        <button className="button" onClick={props.onReveal}>
          Ver pasta
        </button>
        <button className="button" onClick={props.onChangeFolder}>
          Trocar pasta
        </button>
      </section>
    </>
  )
}
