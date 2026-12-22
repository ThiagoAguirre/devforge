import { useSyncExternalStore } from 'react'

/** Preferências de aparência. Ficam só neste computador; sem armazenamento, valem até fechar. */
export type Theme = 'light' | 'dark'

const THEME_KEY = 'devforge.theme'
const SIDEBAR_KEY = 'devforge.sidebar'
const narrow = window.matchMedia('(max-width: 1080px)')
const listeners = new Set<() => void>()

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Vale só nesta sessão
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  narrow.addEventListener('change', listener)
  return () => {
    listeners.delete(listener)
    narrow.removeEventListener('change', listener)
  }
}

let theme: Theme = read(THEME_KEY) === 'dark' ? 'dark' : 'light'
/** null segue a largura da janela até a pessoa escolher */
let sidebar = read(SIDEBAR_KEY)

export const applyTheme = (): void => {
  document.documentElement.dataset.theme = theme
}

export const useTheme = (): Theme => useSyncExternalStore(subscribe, () => theme)

export function toggleTheme(): void {
  theme = theme === 'light' ? 'dark' : 'light'
  applyTheme()
  write(THEME_KEY, theme)
}

const isCollapsed = (): boolean => (sidebar === null ? narrow.matches : sidebar === 'collapsed')

export const useSidebarCollapsed = (): boolean => useSyncExternalStore(subscribe, isCollapsed)

export function toggleSidebar(): void {
  sidebar = isCollapsed() ? 'open' : 'collapsed'
  write(SIDEBAR_KEY, sidebar)
}
