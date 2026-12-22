import type { IconName } from '../components/Icon'
import { Sidebar } from '../components/Sidebar'
import { ArchitectureModule } from '../modules/architecture/ArchitectureModule'
import { ConceptsModule } from '../modules/ConceptsModule'
import { RedisModule } from '../modules/RedisModule'
import { DockerModule } from '../modules/DockerModule'
import { Learn } from '../modules/kafka/Learn'
import { NetworksModule } from '../modules/NetworksModule'
import { Start } from './Start'

const SECTIONS = [
  { id: 'start', label: 'Início', icon: 'overview', title: '' },
  { id: 'redis', label: 'Redis', icon: 'redis', title: 'Redis' },
  { id: 'docker', label: 'Docker', icon: 'docker', title: 'Docker deste computador' },
  { id: 'networks', label: 'Redes', icon: 'network', title: 'Redes do Docker' },
  { id: 'architecture', label: 'Arquiteturas', icon: 'architecture', title: 'Arquiteturas' },
  { id: 'concepts', label: 'Conceitos', icon: 'book', title: 'Conceitos' },
  { id: 'kafka', label: 'Aprender Kafka', icon: 'kafka', title: 'Aprender Kafka' }
] as const satisfies { id: string; label: string; icon: IconName; title: string }[]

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
  return (
    <div className="app">
      <Sidebar
        label="Navegação"
        active={section}
        items={SECTIONS.map((item) => ({ ...item, onSelect: () => onSection(item.id) }))}
      />
      {section === 'start' ? (
        <Start
          onConnection={onConnection}
          onProject={onProject}
          onDocker={() => onSection('docker')}
          onTool={onSection}
        />
      ) : (
        <main className={`project ${section}`}>
          <header>
            <h1>{SECTIONS.find((item) => item.id === section)!.title}</h1>
          </header>
          <div className="module">
            {section === 'redis' && <RedisModule projectId={null} />}
            {section === 'docker' && <DockerModule projectId={null} />}
            {section === 'networks' && <NetworksModule projectId={null} />}
            {section === 'architecture' && <ArchitectureModule projectId={null} />}
            {section === 'concepts' && <ConceptsModule projectId={null} />}
            {section === 'kafka' && <Learn />}
          </div>
        </main>
      )}
    </div>
  )
}
