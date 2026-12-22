import { useCallback, useState } from 'react'
import type { ComposeAction, ComposeStack } from '@shared/docker'
import { Empty, ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'

const REFRESH_MS = 5000

const RUNNING: Record<ComposeAction, string> = {
  up: 'Subindo o ambiente. Na primeira vez, baixar as imagens pode demorar.',
  build: 'Construindo as imagens e subindo o ambiente.',
  pull: 'Baixando as imagens mais novas.',
  start: 'Iniciando.',
  stop: 'Parando.',
  restart: 'Reiniciando.',
  down: 'Derrubando o ambiente.'
}

/** Ambientes inteiros do Docker Compose: sobe, para e derruba todos os serviços juntos. */
export function ComposeStacks({ projectId }: { projectId: string | null }): React.JSX.Element {
  const api = window.devforge.docker
  const { data, error, reload } = useRemote(
    useCallback(() => api.stacks(projectId), [api, projectId]),
    REFRESH_MS
  )
  const [running, setRunning] = useState<ComposeAction | null>(null)
  const action = useAction()

  const act = async (stack: ComposeStack, name: ComposeAction): Promise<void> => {
    if (
      name === 'down' &&
      !window.confirm(
        `Derrubar ${stack.name}? Os containers e a rede são removidos. Os volumes, com os dados dos bancos, ficam.`
      )
    ) {
      return
    }
    setRunning(name)
    await action.run(api.compose(projectId, stack.own ? null : stack.name, name))
    setRunning(null)
    await reload()
  }

  return (
    <>
      <ErrorBox>{action.error ?? error}</ErrorBox>
      {running && <p role="status">{RUNNING[running]}</p>}
      {!data && !error && <p className="hint">Carregando…</p>}
      {data?.length === 0 && (
        <Empty title="Nenhum ambiente do Compose">
          {projectId
            ? 'A pasta deste projeto não tem um arquivo do Docker Compose.'
            : 'Abra um projeto com Docker Compose para subir o ambiente dele.'}
        </Empty>
      )}
      {data?.map((stack) => (
        <Stack
          key={stack.own ? '' : stack.name}
          stack={stack}
          busy={action.busy}
          act={(name) => void act(stack, name)}
        />
      ))}
    </>
  )
}

interface StackProps {
  stack: ComposeStack
  busy: boolean
  act: (action: ComposeAction) => void
}

function Stack({ stack, busy, act }: StackProps): React.JSX.Element {
  const { services, own } = stack
  const up = services.filter((service) => service.state === 'running').length
  const button = (id: ComposeAction, label: string, style = ''): React.JSX.Element => (
    <button className={`button small ${style}`} disabled={busy} onClick={() => act(id)}>
      {label}
    </button>
  )
  return (
    <section className="network" aria-label={stack.name}>
      <h3>{stack.name}</h3>
      <p className="path">
        {stack.detail} · {up} de {services.length} rodando
      </p>
      <div className="toolbar">
        {own && up < services.length && button('up', 'Subir tudo', 'accent')}
        {own && button('build', 'Reconstruir')}
        {own && button('pull', 'Atualizar imagens')}
        {!own && up < services.length && button('start', 'Iniciar tudo')}
        {up > 0 && button('restart', 'Reiniciar')}
        {up > 0 && button('stop', 'Parar tudo')}
        {button('down', 'Derrubar')}
      </div>
      <ErrorBox>{stack.problem}</ErrorBox>
      <ul>
        {services.map((service, i) => (
          <li key={`${service.name}:${i}`}>
            <strong>
              <i className={`dot ${service.state}`} /> {service.name}
            </strong>
            <span className="path">{service.image ?? 'imagem do projeto'}</span>
            {service.ports.length > 0 && <span className="path">{service.ports.join(', ')}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
