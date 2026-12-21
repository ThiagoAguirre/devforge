import { useCallback, useState } from 'react'
import type { AgentId } from '@shared/types'
import type { IconName } from '../components/Icon'
import { Sidebar } from '../components/Sidebar'
import { ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'
import { ArchitectureModule } from './project/architecture/ArchitectureModule'
import { AskBox } from './project/AskBox'
import { AwsModule } from './project/AwsModule'
import { ConceptsModule } from './project/ConceptsModule'
import { DatabaseModule } from './project/database/DatabaseModule'
import { DockerModule } from './project/DockerModule'
import { KafkaModule } from './project/kafka/KafkaModule'
import { NetworksModule } from './project/NetworksModule'
import { RedisModule } from './project/RedisModule'
import { Overview } from './project/Overview'
import { TerminalPanel, type TerminalTab } from './project/TerminalPanel'

const REFRESH_MS = 5000

const MODULES = [
  { id: 'overview', label: 'Visão geral', icon: 'overview' },
  { id: 'terminal', label: 'Terminal', icon: 'terminal' },
  { id: 'database', label: 'Banco de dados', icon: 'database' },
  { id: 'redis', label: 'Redis', icon: 'redis' },
  { id: 'docker', label: 'Docker', icon: 'docker' },
  { id: 'networks', label: 'Redes', icon: 'network' },
  { id: 'architecture', label: 'Arquitetura', icon: 'architecture' },
  { id: 'concepts', label: 'Conceitos', icon: 'book' },
  { id: 'kafka', label: 'Kafka', icon: 'kafka' },
  { id: 'aws', label: 'AWS', icon: 'cloud' }
] as const satisfies { id: string; label: string; icon: IconName }[]

type ModuleId = (typeof MODULES)[number]['id']

export type Destination =
  { module: 'database'; connectionId?: string } | { module: Exclude<ModuleId, 'database'> }

interface ProjectScreenProps {
  destination?: Destination
  projectId: string
  /** Projeto recém-criado: começa no terminal, com o agente construindo */
  build: boolean
  onBack: () => void
}

export function ProjectScreen({
  projectId,
  build,
  onBack,
  destination
}: ProjectScreenProps): React.JSX.Element {
  const [active, setActive] = useState<ModuleId>(
    build ? 'terminal' : (destination?.module ?? 'overview')
  )
  // Depois de aberto, o banco continua montado para não perder a consulta ao trocar de tela
  const [databaseOpened, setDatabaseOpened] = useState(destination?.module === 'database')
  const [tab, setTab] = useState<TerminalTab | null>(null)
  const [composeRun, setComposeRun] = useState(0)
  const load = useCallback(() => window.devforge.projects.overview(projectId), [projectId])
  const { data: overview, error } = useRemote(load, REFRESH_MS)
  const action = useAction()

  const agent: AgentId = overview?.project.agent ?? 'claude'

  const open = (id: ModuleId): void => {
    if (id === 'database') setDatabaseOpened(true)
    setActive(id)
  }

  const openTerminal = (next: TerminalTab): void => {
    setTab(next)
    setActive('terminal')
  }

  return (
    <div className="app">
      <Sidebar
        label="Módulos do projeto"
        active={active}
        onLogo={onBack}
        items={MODULES.map((item) => ({ ...item, onSelect: () => open(item.id) }))}
      />
      <main className={`project ${active}`}>
        <header>
          <div className="eyebrow">{MODULES.find((item) => item.id === active)!.label}</div>
          <h1>{overview?.project.name ?? '…'}</h1>
          <div className="path">{overview?.project.path}</div>
        </header>
        <ErrorBox>{action.error ?? error}</ErrorBox>
        {overview && (
          <>
            <div className="module" hidden={active !== 'overview'}>
              <Overview
                overview={overview}
                onSql={() => open('database')}
                onArchitecture={() => open('architecture')}
                onAgent={() => openTerminal(agent)}
                onReveal={() => void action.run(window.devforge.projects.reveal(projectId))}
                onComposeUp={() => {
                  setComposeRun((run) => run + 1)
                  openTerminal('compose')
                }}
              />
              <AskBox projectId={projectId} agent={agent} />
            </div>
            {databaseOpened && (
              <div className="module" hidden={active !== 'database'}>
                <DatabaseModule
                  projectId={projectId}
                  agent={agent}
                  initialId={
                    destination?.module === 'database' ? destination.connectionId : undefined
                  }
                />
              </div>
            )}
            {active === 'terminal' && (
              <TerminalPanel
                projectId={projectId}
                tab={tab ?? (build ? agent : 'shell')}
                onTab={setTab}
                buildAgent={build ? agent : null}
                composeRun={composeRun}
              />
            )}
            {active !== 'overview' && active !== 'database' && active !== 'terminal' && (
              <div className="module">
                {active === 'redis' && <RedisModule projectId={projectId} />}
                {active === 'docker' && <DockerModule projectId={projectId} />}
                {active === 'networks' && <NetworksModule projectId={projectId} />}
                {active === 'architecture' && <ArchitectureModule projectId={projectId} />}
                {active === 'concepts' && <ConceptsModule projectId={projectId} />}
                {active === 'kafka' && <KafkaModule projectId={projectId} />}
                {active === 'aws' && <AwsModule projectId={projectId} />}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}
