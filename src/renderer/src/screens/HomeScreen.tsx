import { useState } from 'react'
import type { ConnectionKind } from '@shared/connections'
import type { IconName } from '../components/Icon'
import { HelpButton, ModuleHelp } from '../components/ModuleHelp'
import { Sidebar } from '../components/Sidebar'
import { setWelcome, useWelcome } from '../lib/preferences'
import { ArchitectureModule } from '../modules/architecture/ArchitectureModule'
import { BackupModule } from '../modules/BackupModule'
import { ConceptsModule } from '../modules/ConceptsModule'
import { GuideModule } from '../modules/GuideModule'
import { RedisModule } from '../modules/RedisModule'
import { HttpModule } from '../modules/http/HttpModule'
import { DockerModule } from '../modules/DockerModule'
import { Learn } from '../modules/kafka/Learn'
import { Start } from './Start'
import { Welcome } from './Welcome'

const SECTIONS = [
  { id: 'start', label: 'Início', icon: 'overview', title: '' },
  { id: 'redis', label: 'Redis', icon: 'redis', group: 'Dados', title: 'Redis' },
  { id: 'http', label: 'Cliente HTTP', icon: 'code', group: 'Dados', title: 'Cliente HTTP' },
  {
    id: 'docker',
    label: 'Docker',
    icon: 'docker',
    group: 'Infraestrutura',
    title: 'Docker deste computador'
  },
  {
    id: 'architecture',
    label: 'Arquiteturas',
    icon: 'architecture',
    group: 'Arquitetura',
    title: 'Arquiteturas'
  },
  { id: 'concepts', label: 'Conceitos', icon: 'book', group: 'Aprender', title: 'Conceitos' },
  { id: 'kafka', label: 'Kafka', icon: 'kafka', group: 'Aprender', title: 'Aprender Kafka' },
  { id: 'guide', label: 'Guia', icon: 'help', group: 'Aplicativo', title: 'Guia do DevForge' },
  { id: 'backup', label: 'Backup', icon: 'disk', group: 'Aplicativo', title: 'Backup do app' }
] as const satisfies { id: string; label: string; icon: IconName; group?: string; title: string }[]

export type HomeSection = (typeof SECTIONS)[number]['id']

interface HomeScreenProps {
  section: HomeSection
  onSection: (section: HomeSection) => void
  onConnection: (id: string) => void
  onProject: (id: string) => void
}

/** Tudo que funciona sem abrir um projeto. */
export function HomeScreen(props: HomeScreenProps): React.JSX.Element {
  const { section, onSection, onConnection, onProject } = props
  const welcome = useWelcome()
  const [connect, setConnect] = useState<ConnectionKind | null>(null)

  const go = (next: HomeSection): void => {
    setConnect(null)
    onSection(next)
  }
  /** Banco e AWS abrem pelo formulário de conexão, que fica no Início. */
  const opener = (topic: string): (() => void) | null => {
    const found = SECTIONS.find((item) => item.id === topic)
    if (found) return () => go(found.id)
    if (topic !== 'database' && topic !== 'aws') return null
    return () => {
      setConnect(topic === 'aws' ? 'aws' : 'postgres')
      onSection('start')
    }
  }
  return (
    <div className="app">
      <Sidebar
        label="Navegação"
        active={section}
        onLogo={() => go('start')}
        items={SECTIONS.map((item) => ({ ...item, onSelect: () => go(item.id) }))}
      />
      {section === 'start' ? (
        <Start
          initialKind={connect}
          onConnection={onConnection}
          onProject={onProject}
          onTool={go}
        />
      ) : (
        <main className={`project ${section}`}>
          <header className="with-action">
            <h1>{SECTIONS.find((item) => item.id === section)!.title}</h1>
            <HelpButton topic={section} />
          </header>
          <ModuleHelp topic={section} />
          <div className="module">
            {section === 'redis' && <RedisModule projectId={null} />}
            {section === 'http' && <HttpModule projectId={null} />}
            {section === 'docker' && <DockerModule projectId={null} />}
            {section === 'architecture' && <ArchitectureModule projectId={null} />}
            {section === 'concepts' && <ConceptsModule projectId={null} />}
            {section === 'kafka' && <Learn />}
            {section === 'guide' && (
              <GuideModule opener={opener} onWelcome={() => setWelcome(true)} />
            )}
            {section === 'backup' && <BackupModule />}
          </div>
        </main>
      )}
      {welcome && (
        <Welcome
          onClose={() => setWelcome(false)}
          onGuide={() => {
            setWelcome(false)
            go('guide')
          }}
        />
      )}
    </div>
  )
}
