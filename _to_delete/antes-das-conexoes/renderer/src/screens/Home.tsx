import { useEffect, useState } from 'react'
import type { Project } from '@shared/types'
import { Icon } from '../components/Icon'
import { Sidebar } from '../components/Sidebar'

interface HomeProps {
  onNew: () => void
  onOpen: (project: Project) => void
}

export function Home({ onNew, onOpen }: HomeProps): React.JSX.Element {
  const [projects, setProjects] = useState<Project[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void window.devforge.projects.list().then((result) => {
      if (result.ok) setProjects(result.value)
      else setError(result.error)
    })
  }, [])

  const openFolder = async (): Promise<void> => {
    const result = await window.devforge.projects.openFolder()
    if (!result.ok) setError(result.error)
    else if (result.value) onOpen(result.value)
  }

  const forget = async (project: Project): Promise<void> => {
    const result = await window.devforge.projects.forget(project.id)
    if (result.ok) setProjects((list) => list.filter((item) => item.id !== project.id))
    else setError(result.error)
  }

  return (
    <div className="app">
      <Sidebar
        label="Navegação"
        active="projects"
        items={[
          { id: 'projects', label: 'Projetos', icon: 'folder', onSelect: () => {} },
          { id: 'new', label: 'Novo projeto', icon: 'plus', onSelect: onNew }
        ]}
      />
      <main className="home">
        <h1>Para onde?</h1>
        <div className="row">
          <button className="button accent" onClick={onNew}>
            <Icon name="plus" size={18} />
            Novo projeto
          </button>
          <button className="button" onClick={openFolder}>
            <Icon name="folder" size={18} />
            Abrir pasta
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {projects.length > 0 && (
          <ul className="recent" aria-label="Projetos recentes">
            {projects.map((project) => (
              <li key={project.id}>
                <button className="recent-open" onClick={() => onOpen(project)}>
                  <strong>{project.name}</strong>
                  <span className="path">{project.path}</span>
                </button>
                <button
                  className="icon-button"
                  aria-label={`Tirar ${project.name} da lista`}
                  title="Tirar da lista (não apaga os arquivos)"
                  onClick={() => forget(project)}
                >
                  <Icon name="close" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}
