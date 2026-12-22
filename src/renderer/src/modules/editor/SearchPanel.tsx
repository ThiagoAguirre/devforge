import { useEffect, useRef, useState } from 'react'
import type { SearchResult } from '@shared/files'
import { ErrorBox } from '../../components/ui'
import { nameOf, parentOf, type Place } from './session'

const WAIT_MS = 300

interface SearchPanelProps {
  projectId: string
  onOpen: (path: string, place: Place) => void
}

/** Procura um texto em todos os arquivos, enquanto a pessoa digita. */
export function SearchPanel({ projectId, onOpen }: SearchPanelProps): React.JSX.Element {
  const [text, setText] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [found, setFound] = useState<{ result: SearchResult | null; error: string | null }>({
    result: null,
    error: null
  })
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.focus(), [])

  useEffect(() => {
    const id = crypto.randomUUID()
    let stopped = false
    const timer = setTimeout(async () => {
      if (text === '') return setFound({ result: null, error: null })
      const search = { text, matchCase, wholeWord }
      const answer = await window.devforge.files.search(projectId, search, id)
      if (stopped) return
      setFound(
        answer.ok ? { result: answer.value, error: null } : { result: null, error: answer.error }
      )
    }, WAIT_MS)
    return () => {
      stopped = true
      clearTimeout(timer)
      void window.devforge.requests.cancel(id)
    }
  }, [projectId, text, matchCase, wholeWord])

  const { result, error } = found
  const total = result?.files.reduce((sum, file) => sum + file.lines.length, 0) ?? 0
  return (
    <div className="code-search">
      <input
        ref={input}
        className="schema-search"
        aria-label="Buscar em todos os arquivos"
        placeholder="Buscar em todos os arquivos"
        spellCheck={false}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="tabs">
        <button
          aria-pressed={matchCase}
          title="Diferenciar maiúsculas de minúsculas"
          onClick={() => setMatchCase(!matchCase)}
        >
          Aa
        </button>
        <button aria-pressed={wholeWord} onClick={() => setWholeWord(!wholeWord)}>
          Palavra inteira
        </button>
      </div>
      <ErrorBox>{error}</ErrorBox>
      {result && text !== '' && (
        <p className="hint" role="status">
          {total === 0
            ? 'Nada encontrado.'
            : `${total} ${total === 1 ? 'resultado' : 'resultados'} em ${result.files.length} ${result.files.length === 1 ? 'arquivo' : 'arquivos'}`}
          {result.truncated && '. Há mais: escreva algo mais específico.'}
        </p>
      )}
      {result && text !== '' && (
        <div className="code-results">
          {result.files.map((file) => (
            <details key={file.path} open>
              <summary title={file.path}>
                {nameOf(file.path)} <small>{parentOf(file.path)}</small>
              </summary>
              {file.lines.map((item) => (
                <button
                  key={`${item.line}:${item.column}`}
                  title={`Linha ${item.line}`}
                  onClick={() => onOpen(file.path, item)}
                >
                  {item.excerpt.slice(0, item.start)}
                  <mark>{item.excerpt.slice(item.start, item.start + item.length)}</mark>
                  {item.excerpt.slice(item.start + item.length)}
                </button>
              ))}
            </details>
          ))}
        </div>
      )}
    </div>
  )
}
