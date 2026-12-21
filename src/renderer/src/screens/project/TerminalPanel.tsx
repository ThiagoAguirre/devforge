import { useState } from 'react'
import { AGENTS, type AgentId } from '@shared/types'
import { Tabs } from '../../components/ui'
import { TerminalView } from '../../components/TerminalView'

export type TerminalTab = 'shell' | 'compose' | AgentId

interface TerminalPanelProps {
  projectId: string
  tab: TerminalTab
  onTab: (tab: TerminalTab) => void
  /** Agente que está construindo o projeto recém-criado */
  buildAgent: AgentId | null
  /** Quantas vezes "Subir ambiente" foi clicado; 0 esconde a aba */
  composeRun: number
}

export function TerminalPanel(props: TerminalPanelProps): React.JSX.Element {
  const { projectId, tab, onTab, buildAgent, composeRun } = props
  const [restarts, setRestarts] = useState(0)

  const tabs: { id: TerminalTab; label: string }[] = [
    { id: 'shell', label: 'Terminal' },
    ...AGENTS,
    ...(composeRun > 0 ? [{ id: 'compose' as const, label: 'Docker' }] : [])
  ]
  const isAgent = tab === 'claude' || tab === 'codex'
  const kind = isAgent ? (tab === buildAgent && restarts === 0 ? 'build' : 'agent') : tab

  const select = (next: TerminalTab): void => {
    setRestarts(0)
    onTab(next)
  }

  return (
    <section className="panel terminal" aria-label="Terminal">
      <div className="panel-title">
        <Tabs label="Terminais" tabs={tabs} active={tab} onSelect={select} />
        <button className="text-button" onClick={() => setRestarts((count) => count + 1)}>
          Reiniciar
        </button>
      </div>
      <TerminalView
        key={`${tab}:${restarts}`}
        projectId={projectId}
        kind={kind}
        agent={isAgent ? tab : undefined}
        restart={restarts > 0}
      />
    </section>
  )
}
