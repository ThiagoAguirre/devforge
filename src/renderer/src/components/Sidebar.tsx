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
          aria-label="Voltar aos aplicativos"
          title="Aplicativos"
        >
          <span className="logo" />
          <strong>DevForge</strong>
        </button>
      ) : (
        <span className="logo-button">
          <span className="logo" />
        </span>
      )}
      {onLogo && (
        <button
          className="sidebar-item back-projects"
          onClick={onLogo}
          title="Voltar aos aplicativos"
        >
          <Icon name="overview" />
          <span>Aplicativos</span>
        </button>
      )}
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
          <span>{item.label}</span>
        </button>
      ))}
    </nav>
  )
}
