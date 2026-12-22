import { useState } from 'react'
import { Icon, type IconName } from './Icon'

interface SidebarItem {
  id: string
  label: string
  icon: IconName
  onSelect: () => void
}

interface SidebarProps {
  label: string
  items: SidebarItem[]
  active?: string
  onLogo?: () => void
}

export function Sidebar({ label, items, active, onLogo }: SidebarProps): React.JSX.Element {
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme ?? 'light')
  const toggleTheme = (): void => {
    const next = theme === 'light' ? 'dark' : 'light'
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('devforge.theme', next) } catch { /* preferência apenas nesta sessão */ }
    setTheme(next)
  }
  return (
    <nav className="sidebar" aria-label={label}>
      {onLogo ? (
        <button
          className="logo-button"
          onClick={onLogo}
          aria-label="Voltar ao início"
          title="Início"
        >
          <span className="logo" />
          <span className="nav-label">DevForge</span>
        </button>
      ) : (
        <span className="logo-button">
          <span className="logo" />
          <span className="nav-label">DevForge</span>
        </span>
      )}
      <span className="nav-label nav-heading">{label}</span>
      {items.map((item) => (
        <button
          key={item.id}
          className="sidebar-item"
          aria-label={item.label}
          aria-current={item.id === active ? 'page' : undefined}
          title={item.label}
          onClick={item.onSelect}
        >
          <Icon name={item.icon} />
          <span className="nav-label">{item.label}</span>
        </button>
      ))}
      <button className="sidebar-item theme-toggle" onClick={toggleTheme} title="Alternar tema" aria-label={theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro'}>
        <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span><span className="nav-label">{theme === 'light' ? 'Tema escuro' : 'Tema claro'}</span>
      </button>
    </nav>
  )
}
