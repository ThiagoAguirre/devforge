import { useState } from 'react'
import { AGENTS, type RunCommand, type TerminalTarget } from '@shared/types'
import { TerminalView } from '../components/TerminalView'
import { ErrorBox, Tabs } from '../components/ui'
import { useAction } from '../lib/remote'

interface TerminalPanelProps {
  projectId: string
  target: TerminalTarget
  onTarget: (target: TerminalTarget) => void
  /** Comandos que a pessoa já mandou rodar; cada um tem sua aba */
  started: RunCommand[]
}

export function TerminalPanel(props: TerminalPanelProps): React.JSX.Element {
  const { projectId, target, onTarget, started } = props
  const [restarts, setRestarts] = useState(0)
  const action = useAction()

  const restart = async (): Promise<void> => {
    if (await action.run(window.devforge.terminal.open(projectId, target, true))) {
      setRestarts((count) => count + 1)
    }
  }

  return (
    <section className="panel terminal" aria-label="Terminal">
      <div className="panel-title">
        <Tabs<TerminalTarget>
          label="Terminais"
          active={target}
          onSelect={onTarget}
          tabs={[
            { id: 'shell', label: 'Terminal' },
            ...AGENTS,
            ...started.map((item) => ({ id: `run:${item.id}` as const, label: item.label }))
          ]}
        />
        <button className="text-button" disabled={action.busy} onClick={restart}>
          Reiniciar
        </button>
      </div>
      <ErrorBox>{action.error}</ErrorBox>
      <TerminalView key={`${target}:${restarts}`} projectId={projectId} target={target} />
    </section>
  )
}
