import { useCallback, useState } from 'react'
import type { RunCommand, TerminalTarget } from '@shared/types'
import type { IconName } from '../components/Icon'
import { Sidebar } from '../components/Sidebar'
import { ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'
import { ArchitectureModule } from '../modules/architecture/ArchitectureModule'
import { AskBox } from '../modules/AskBox'
import { AwsModule } from '../modules/AwsModule'
import { ConceptsModule } from '../modules/ConceptsModule'
import { DatabaseModule } from '../modules/database/DatabaseModule'
import { RedisModule } from '../modules/RedisModule'
import { DockerModule } from '../modules/DockerModule'
import { KafkaModule } from '../modules/kafka/KafkaModule'
import { NetworksModule } from '../modules/NetworksModule'
import { Overview } from '../modules/Overview'
import { TerminalPanel } from '../modules/TerminalPanel'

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

interface ProjectScreenProps {
  projectId: string
  onBack: () => void
}

export function ProjectScreen({ projectId, onBack }: ProjectScreenProps): React.JSX.Element {
  const [active, setActive] = useState<ModuleId>('overview')
  // Depois de aberto, o banco continua montado para não perder a consulta ao trocar de tela
  const [databaseOpened, setDatabaseOpened] = useState(false)
  const [target, setTarget] = useState<TerminalTarget>('shell')
  const [started, setStarted] = useState<RunCommand[]>([])
  const load = useCallback(() => window.devforge.projects.overview(projectId), [projectId])
  const { data: overview, error, reload } = useRemote(load, REFRESH_MS)
  const action = useAction()

  const open = (id: ModuleId): void => {
    if (id === 'database') setDatabaseOpened(true)
    setActive(id)
  }

  /** Clicar de novo no mesmo comando encerra o anterior e roda outra vez. */
  const runCommand = async (command: RunCommand): Promise<void> => {
    const next = `run:${command.id}` as const
    if (!(await action.run(window.devforge.terminal.open(projectId, next, true)))) return
    setStarted((list) => (list.some((item) => item.id === command.id) ? list : [...list, command]))
    setTarget(next)
    setActive('terminal')
  }

  const changeFolder = async (): Promise<void> => {
    const result = await action.run(window.devforge.projects.changeFolder(projectId))
    if (!result?.value) return
    setStarted([])
    setTarget('shell')
    await reload()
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
                onRun={runCommand}
                onReveal={() => void action.run(window.devforge.projects.reveal(projectId))}
                onChangeFolder={changeFolder}
              />
              <AskBox projectId={projectId} />
            </div>
            {databaseOpened && (
              <div className="module" hidden={active !== 'database'}>
                <DatabaseModule projectId={projectId} />
              </div>
            )}
            {active === 'terminal' && (
              <TerminalPanel
                projectId={projectId}
                target={target}
                onTarget={setTarget}
                started={started}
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
