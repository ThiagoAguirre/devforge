import { useCallback, useState } from 'react'
import { Modal } from '../../components/Modal'
import { ErrorBox } from '../../components/ui'
import { rankFiles } from '../../lib/file-search'
import { useRemote } from '../../lib/remote'
import { nameOf, parentOf } from './session'

interface QuickOpenProps {
  projectId: string
  onOpen: (path: string) => void
  onClose: () => void
}

/** Abre um arquivo digitando parte do nome. */
export function QuickOpen({ projectId, onOpen, onClose }: QuickOpenProps): React.JSX.Element {
  const load = useCallback(() => window.devforge.files.all(projectId), [projectId])
  const { data, error } = useRemote(load)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const shown = data ? rankFiles(query, data) : []
  const current = Math.min(at, shown.length - 1)

  return (
    <Modal title="Abrir arquivo" className="quick-open" onClose={onClose}>
      <input
        autoFocus
        className="schema-search"
        aria-label="Nome do arquivo"
        aria-controls="quick-open-list"
        aria-activedescendant={shown.length > 0 ? `quick-open-${current}` : undefined}
        placeholder="Parte do nome ou do caminho"
        spellCheck={false}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setAt(0)
        }}
        onKeyDown={(event) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
          if (step && shown.length > 0) {
            event.preventDefault()
            const next = (current + step + shown.length) % shown.length
            setAt(next)
            document.getElementById(`quick-open-${next}`)?.scrollIntoView({ block: 'nearest' })
          }
          if (event.key === 'Enter' && shown[current]) {
            // Sem isto, o Enter ainda chegaria ao editor e quebraria a linha
            event.preventDefault()
            onOpen(shown[current])
          }
        }}
      />
      <ErrorBox>{error}</ErrorBox>
      {data && shown.length === 0 && <p className="hint">Nenhum arquivo com esse nome.</p>}
      <div id="quick-open-list" role="listbox" aria-label="Arquivos encontrados">
        {shown.map((path, i) => (
          <button
            key={path}
            id={`quick-open-${i}`}
            role="option"
            aria-selected={i === current}
            tabIndex={-1}
            onClick={() => onOpen(path)}
          >
            {nameOf(path)} <small>{parentOf(path)}</small>
          </button>
        ))}
      </div>
    </Modal>
  )
}
