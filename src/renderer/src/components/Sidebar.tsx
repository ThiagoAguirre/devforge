import { Fragment } from 'react'
import { toggleSidebar, toggleTheme, useSidebarCollapsed, useTheme } from '../lib/preferences'
import { Icon, type IconName } from './Icon'

interface SidebarItem {
  id: string
  label: string
  icon: IconName
  /** Título mostrado quando o grupo muda de um item para o outro */
  group?: string
  onSelect: () => void
}

interface SidebarProps {
  label: string
  items: SidebarItem[]
  active?: string
  onLogo: () => void
}

export function Sidebar({ label, items, active, onLogo }: SidebarProps): React.JSX.Element {
  const theme = useTheme()
  const collapsed = useSidebarCollapsed()
  const themeLabel = theme === 'light' ? 'Tema escuro' : 'Tema claro'
  const sizeLabel = collapsed ? 'Expandir menu' : 'Recolher menu'
  return (
    <nav className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label={label}>
      <button className="logo-button" onClick={onLogo} aria-label="Voltar ao início" title="Início">
        <span className="logo" />
        <span className="nav-label">DevForge</span>
      </button>
      <div className="sidebar-items">
        {items.map((item, i) => (
          <Fragment key={item.id}>
            {item.group && item.group !== items[i - 1]?.group && (
              <div className="nav-heading">{item.group}</div>
            )}
            <button
              className="sidebar-item"
              aria-label={item.label}
              aria-current={item.id === active ? 'page' : undefined}
              title={item.label}
              onClick={item.onSelect}
            >
              <Icon name={item.icon} />
              <span className="nav-label">{item.label}</span>
            </button>
          </Fragment>
        ))}
      </div>
      <div className="sidebar-foot">
        <button
          className="sidebar-item"
          onClick={toggleTheme}
          aria-label={themeLabel}
          title={themeLabel}
        >
          <Icon name={theme === 'light' ? 'moon' : 'sun'} />
          <span className="nav-label">{themeLabel}</span>
        </button>
        <button
          className="sidebar-item"
          onClick={toggleSidebar}
          aria-label={sizeLabel}
          aria-expanded={!collapsed}
          title={sizeLabel}
        >
          <Icon name="sidebar" />
          <span className="nav-label">{sizeLabel}</span>
        </button>
      </div>
    </nav>
  )
}
