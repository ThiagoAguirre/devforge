import type { ReactNode } from 'react'

export function ErrorBox({ children }: { children: ReactNode }): React.JSX.Element | null {
  if (!children) return null
  return (
    <p className="error" role="alert">
      {children}
    </p>
  )
}

interface TabsProps<T extends string> {
  label: string
  tabs: { id: T; label: string }[]
  active: T
  onSelect: (id: T) => void
}

export function Tabs<T extends string>(props: TabsProps<T>): React.JSX.Element {
  return (
    <div className="tabs" role="tablist" aria-label={props.label}>
      {props.tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={tab.id === props.active}
          onClick={() => props.onSelect(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export function Empty({
  title,
  children
}: {
  title: string
  children?: ReactNode
}): React.JSX.Element {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </div>
  )
}
