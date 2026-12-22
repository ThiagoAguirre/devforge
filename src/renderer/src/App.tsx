import { useState } from 'react'
import { ConnectionScreen } from './screens/ConnectionScreen'
import { HomeScreen, type HomeSection } from './screens/HomeScreen'
import { ProjectScreen } from './screens/ProjectScreen'

type Route =
  | { screen: 'home'; section: HomeSection }
  | { screen: 'connection'; id: string }
  | { screen: 'project'; id: string }

function App(): React.JSX.Element {
  const [route, setRoute] = useState<Route>({ screen: 'home', section: 'start' })
  const goHome = (section: HomeSection = 'start'): void => setRoute({ screen: 'home', section })
  const openConnection = (id: string): void => setRoute({ screen: 'connection', id })

  switch (route.screen) {
    case 'home':
      return (
        <HomeScreen
          section={route.section}
          onSection={goHome}
          onConnection={openConnection}
          onProject={(id) => setRoute({ screen: 'project', id })}
        />
      )
    case 'connection':
      return (
        <ConnectionScreen
          key={route.id}
          connectionId={route.id}
          onOpen={openConnection}
          onBack={() => goHome()}
        />
      )
    case 'project':
      return <ProjectScreen key={route.id} projectId={route.id} onBack={() => goHome()} />
  }
}

export default App
