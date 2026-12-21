import { useState } from 'react'
import type { Project } from '@shared/types'
import { Workspace } from './screens/Workspace'
import { NewProject } from './screens/NewProject'
import { ProjectScreen, type Destination } from './screens/ProjectScreen'

type Route =
  | { screen: 'home' }
  | { screen: 'new' }
  | { screen: 'project'; id: string; build: boolean; destination?: Destination }

function App(): React.JSX.Element {
  const [route, setRoute] = useState<Route>({ screen: 'home' })
  const goHome = (): void => setRoute({ screen: 'home' })
  const openProject = (project: Project, build = false): void =>
    setRoute({ screen: 'project', id: project.id, build })

  switch (route.screen) {
    case 'home':
      return (
        <Workspace
          onNew={() => setRoute({ screen: 'new' })}
          onOpen={(project, destination) =>
            setRoute({ screen: 'project', id: project.id, build: false, destination })
          }
        />
      )
    case 'new':
      return <NewProject onBack={goHome} onCreated={(project) => openProject(project, true)} />
    case 'project':
      return (
        <ProjectScreen
          key={route.id}
          projectId={route.id}
          build={route.build}
          destination={route.destination}
          onBack={goHome}
        />
      )
  }
}

export default App
