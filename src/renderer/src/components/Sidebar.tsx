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
    </nav>
  )
}
