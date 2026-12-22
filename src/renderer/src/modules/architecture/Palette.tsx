import { useState } from 'react'
import type { DiagramType } from '@shared/diagram'
import { matches } from '../../lib/search'
import { groupIcon } from './icons'
import { PALETTES, type PaletteItem } from './palette-items'
import { ServiceIcon } from './ServiceIcon'

export const DRAG_TYPE = 'application/x-devforge'

function ItemIcon({ make }: PaletteItem): React.JSX.Element {
  const file = make.group && groupIcon(make.group)
  return file ? (
    <img src={file} alt="" width={26} height={26} draggable={false} />
  ) : (
    <ServiceIcon {...make} size={make.service ? 26 : 20} />
  )
}

interface PaletteProps {
  type: DiagramType
  onAdd: (item: PaletteItem) => void
}

export function Palette({ type, onAdd }: PaletteProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const sections = PALETTES[type]
    .map((section) => ({
      ...section,
      items: section.items.filter(({ label, words = [] }) =>
        matches(search, label, section.title, ...words)
      )
    }))
    .filter((section) => section.items.length > 0)
  return (
    <aside className="palette" aria-label="Peças">
      <input
        type="search"
        aria-label="Buscar peça"
        placeholder="Buscar peça"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {sections.map((section) => (
        // A busca abre todas; a chave refaz a seção para voltar ao estado de antes
        <details
          key={section.title + (search ? '-busca' : '')}
          open={search !== '' || !section.closed}
        >
          <summary>{section.title}</summary>
          {section.items.map((item) => (
            <button
              key={item.key}
              draggable
              onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, item.key)}
              onClick={() => onAdd(item)}
            >
              <span className="item-icon">
                <ItemIcon {...item} />
              </span>
              {item.label}
            </button>
          ))}
        </details>
      ))}
      {sections.length === 0 && <p className="hint">Nada com esse nome.</p>}
    </aside>
  )
}
