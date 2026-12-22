import { lazy, Suspense, useCallback, useState } from 'react'
import type { RunCommand, TerminalTarget } from '@shared/types'
import type { IconName } from '../components/Icon'
import { HelpButton, ModuleHelp } from '../components/ModuleHelp'
import { Sidebar } from '../components/Sidebar'
import { ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'
import { ArchitectureModule } from '../modules/architecture/ArchitectureModule'
import { AskBox } from '../modules/AskBox'
import { AwsModule } from '../modules/AwsModule'
import { ConceptsModule } from '../modules/ConceptsModule'
import { EnvironmentsModule } from '../modules/EnvironmentsModule'
import { DatabaseModule } from '../modules/database/DatabaseModule'
import { RedisModule } from '../modules/RedisModule'
import { HttpModule } from '../modules/http/HttpModule'
import { GitModule } from '../modules/git/GitModule'
import { DockerModule } from '../modules/DockerModule'
import { KafkaModule } from '../modules/kafka/KafkaModule'
import { Overview } from '../modules/Overview'
import { TerminalPanel } from '../modules/TerminalPanel'

const REFRESH_MS = 5000

// O editor é a parte mais pesada do app, então só carrega quando alguém o abre. O idioma vem
// antes, porque o Monaco lê os textos assim que é carregado.
const EditorModule = lazy(async () => {
  await import('virtual:monaco-pt-br')
  const module = await import('../modules/editor/EditorModule')
  return { default: module.EditorModule }
})

const MODULES = [
  { id: 'overview', label: 'Visão geral', icon: 'overview', group: 'Projeto' },
  { id: 'editor', label: 'Código', icon: 'file', group: 'Projeto' },
  { id: 'terminal', label: 'Terminal', icon: 'terminal', group: 'Projeto' },
  { id: 'git', label: 'Git', icon: 'branch', group: 'Projeto' },
  { id: 'environments', label: 'Variáveis', icon: 'key', group: 'Projeto' },
  { id: 'database', label: 'Banco de dados', icon: 'database', group: 'Dados' },
  { id: 'redis', label: 'Redis', icon: 'redis', group: 'Dados' },
  { id: 'kafka', label: 'Kafka', icon: 'kafka', group: 'Dados' },
  { id: 'http', label: 'Cliente HTTP', icon: 'code', group: 'Dados' },
  { id: 'docker', label: 'Docker', icon: 'docker', group: 'Infraestrutura' },
  { id: 'aws', label: 'AWS', icon: 'cloud', group: 'Infraestrutura' },
  { id: 'architecture', label: 'Arquitetura', icon: 'architecture', group: 'Arquitetura' },
  { id: 'concepts', label: 'Conceitos', icon: 'book', group: 'Aprender' }
] as const satisfies { id: string; label: string; icon: IconName; group: string }[]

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
        <header className="with-action">
          <div>
            <div className="eyebrow">{MODULES.find((item) => item.id === active)!.label}</div>
            <h1>{overview?.project.name ?? '…'}</h1>
            <div className="path">{overview?.project.path}</div>
          </div>
          <HelpButton topic={active} />
        </header>
        <ModuleHelp topic={active} />
        <ErrorBox>{action.error ?? error}</ErrorBox>
        {overview && (
          <>
            <div className="module" hidden={active !== 'overview'}>
              <Overview
                overview={overview}
                onSql={() => open('database')}
                onArchitecture={() => open('architecture')}
                onEnvironments={() => open('environments')}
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
                {active === 'editor' && (
                  <Suspense fallback={<p className="hint">Abrindo o editor…</p>}>
                    <EditorModule
                      key={overview.project.path}
                      projectId={projectId}
                      folder={overview.project.path}
                    />
                  </Suspense>
                )}
                {active === 'git' && <GitModule projectId={projectId} />}
                {active === 'environments' && <EnvironmentsModule projectId={projectId} />}
                {active === 'redis' && <RedisModule projectId={projectId} />}
                {active === 'http' && <HttpModule projectId={projectId} />}
                {active === 'docker' && <DockerModule projectId={projectId} />}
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
