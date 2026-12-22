import type { IconName } from '../components/Icon'
import { Sidebar } from '../components/Sidebar'
import { ArchitectureModule } from '../modules/architecture/ArchitectureModule'
import { ConceptsModule } from '../modules/ConceptsModule'
import { RedisModule } from '../modules/RedisModule'
import { HttpModule } from '../modules/http/HttpModule'
import { DockerModule } from '../modules/DockerModule'
import { Learn } from '../modules/kafka/Learn'
import { Start } from './Start'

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
  { id: 'kafka', label: 'Kafka', icon: 'kafka', group: 'Aprender', title: 'Aprender Kafka' }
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
  return (
    <div className="app">
      <Sidebar
        label="Navegação"
        active={section}
        onLogo={() => onSection('start')}
        items={SECTIONS.map((item) => ({ ...item, onSelect: () => onSection(item.id) }))}
      />
      {section === 'start' ? (
        <Start onConnection={onConnection} onProject={onProject} onTool={onSection} />
      ) : (
        <main className={`project ${section}`}>
          <header>
            <h1>{SECTIONS.find((item) => item.id === section)!.title}</h1>
          </header>
          <div className="module">
            {section === 'redis' && <RedisModule projectId={null} />}
            {section === 'http' && <HttpModule projectId={null} />}
            {section === 'docker' && <DockerModule projectId={null} />}
            {section === 'architecture' && <ArchitectureModule projectId={null} />}
            {section === 'concepts' && <ConceptsModule projectId={null} />}
            {section === 'kafka' && <Learn />}
          </div>
        </main>
      )}
    </div>
  )
}
