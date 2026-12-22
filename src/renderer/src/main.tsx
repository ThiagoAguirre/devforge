document.documentElement.dataset.theme = (() => { try { return localStorage.getItem('devforge.theme') === 'dark' ? 'dark' : 'light' } catch { return 'light' } })()
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/space-grotesk/latin-700.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@xterm/xterm/css/xterm.css'
import './assets/main.css'
import './screens/workspace.css'
import './assets/light.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
