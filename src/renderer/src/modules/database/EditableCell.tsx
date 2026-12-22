import { useState } from 'react'

interface EditableCellProps {
  label: string
  value: string | null
  changed: boolean
  /** O que mostrar quando a pessoa ainda não preencheu, em linhas novas */
  empty?: string
  onChange: (value: string | null) => void
}

/** Dois cliques, ou Enter com a célula em foco, abrem a edição. */
export function EditableCell(props: EditableCellProps): React.JSX.Element {
  const { label, value, changed, empty = 'NULL', onChange } = props
  const [draft, setDraft] = useState<string | null>(null)

  if (draft === null) {
    return (
      <td
        tabIndex={0}
        aria-label={label}
        title={value ?? undefined}
        className={`editable ${value === null ? 'null' : ''} ${changed ? 'changed' : ''}`}
        onDoubleClick={() => setDraft(value ?? '')}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          setDraft(value ?? '')
        }}
      >
        {value ?? empty}
      </td>
    )
  }
  const finish = (next: string | null | undefined): void => {
    setDraft(null)
    if (next !== undefined) onChange(next)
  }
  return (
    <td className="editing">
      <textarea
        autoFocus
        aria-label={label}
        rows={draft.includes('\n') || draft.length > 60 ? 4 : 1}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        // Sair sem digitar nada não troca NULL por um texto vazio
        onBlur={() => finish(draft === (value ?? '') ? undefined : draft)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') finish(undefined)
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            finish(draft)
          }
        }}
      />
      {/* onMouseDown chega antes do onBlur do campo */}
      <button
        className="text-button"
        onMouseDown={(event) => {
          event.preventDefault()
          finish(null)
        }}
      >
        NULL
      </button>
    </td>
  )
}
