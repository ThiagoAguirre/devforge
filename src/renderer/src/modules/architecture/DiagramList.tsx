import { useState } from 'react'
import type { Diagram, DiagramType } from '@shared/diagram'
import { Icon } from '../../components/Icon'
import { matches } from '../../lib/search'
import { TYPES, typeLabel } from './palette-items'
import { Thumb } from './Thumb'

interface DiagramListProps {
  diagrams: Diagram[]
  onNew: (type?: DiagramType) => void
  onOpen: (diagram: Diagram) => void
  onDuplicate: (diagram: Diagram) => void
  onRemove: (diagram: Diagram) => void
}

const when = (date: string): string =>
  new Date(date).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export function DiagramList(props: DiagramListProps): React.JSX.Element {
  const { diagrams, onNew, onOpen, onDuplicate, onRemove } = props
  const [type, setType] = useState<DiagramType | null>(null)
  const [search, setSearch] = useState('')
  const found = diagrams.filter(
    (item) => (type === null || item.type === type) && matches(search, item.name)
  )

  if (diagrams.length === 0) {
    return (
      <section className="type-cards" aria-label="Criar o primeiro diagrama">
        {TYPES.map((item) => (
          <button key={item.id} className="card" onClick={() => onNew(item.id)}>
            <Icon name={item.id === 'aws' ? 'cloud' : item.id === 'usecase' ? 'user' : 'network'} />
            <strong>{item.label}</strong>
            <span>{item.help}</span>
          </button>
        ))}
      </section>
    )
  }
  return (
    <>
      <div className="toolbar">
        <div className="segments" role="group" aria-label="Tipo de diagrama">
          <button aria-pressed={type === null} onClick={() => setType(null)}>
            Todos
          </button>
          {TYPES.map((item) => (
            <button key={item.id} aria-pressed={type === item.id} onClick={() => setType(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
        <input
          className="grow"
          type="search"
          aria-label="Buscar diagrama"
          placeholder="Buscar diagrama"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="button small primary" onClick={() => onNew(type ?? undefined)}>
          <Icon name="plus" size={16} /> Novo diagrama
        </button>
      </div>
      {found.length === 0 && <p className="hint">Nenhum diagrama aqui ainda.</p>}
      <ul className="diagram-cards">
        {found.map((item) => (
          <li key={item.id} className="card">
            <button
              className="diagram-open"
              aria-label={`Abrir ${item.name}`}
              onClick={() => onOpen(item)}
            >
              <Thumb drawing={item} />
              <strong title={item.name}>{item.name}</strong>
              <span className="hint">
                {typeLabel(item.type)} · {when(item.updatedAt)}
              </span>
            </button>
            <div className="card-actions">
              <button
                className="icon-button"
                aria-label={`Duplicar ${item.name}`}
                title="Duplicar"
                onClick={() => onDuplicate(item)}
              >
                <Icon name="copy" size={16} />
              </button>
              <button
                className="icon-button"
                aria-label={`Excluir ${item.name}`}
                title="Excluir"
                onClick={() => onRemove(item)}
              >
                <Icon name="trash" size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}
