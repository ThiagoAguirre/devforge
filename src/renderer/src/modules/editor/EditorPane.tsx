import { useEffect, useRef, useState } from 'react'
import { useTheme } from '../../lib/preferences'
import { applyEditorTheme, monaco } from './monaco'
import type { EditorSession, Tab } from './session'

interface EditorPaneProps {
  session: EditorSession
  tab: Tab
  /** Muda quando alguém pede para mostrar um ponto do arquivo que já está aberto */
  jumps: number
}

function StatusBar(props: {
  editor: monaco.editor.IStandaloneCodeEditor | null
  session: EditorSession
  path: string
}): React.JSX.Element {
  const { editor, session, path } = props
  const [place, setPlace] = useState('')
  const [wrap, setWrap] = useState(false)
  const model = session.model(path)

  useEffect(() => {
    if (!editor) return
    const show = (): void => {
      const at = editor.getPosition()
      const selection = editor.getSelection()
      const size = selection ? (editor.getModel()?.getValueInRange(selection).length ?? 0) : 0
      if (at) {
        const chosen = size > 0 ? ` (${size} selecionados)` : ''
        setPlace(`Linha ${at.lineNumber}, coluna ${at.column}${chosen}`)
      }
    }
    const watching = [editor.onDidChangeCursorSelection(show), editor.onDidChangeModel(show)]
    const first = setTimeout(show, 0)
    return () => {
      clearTimeout(first)
      watching.forEach((item) => item.dispose())
    }
  }, [editor])

  return (
    <footer className="code-status">
      <span>{place}</span>
      <span className="end">
        <button
          className="text-button"
          aria-pressed={wrap}
          onClick={() => {
            editor?.updateOptions({ wordWrap: wrap ? 'off' : 'on' })
            setWrap(!wrap)
          }}
        >
          Quebrar linhas
        </button>
        <button
          className="text-button"
          title="F1"
          onClick={() => {
            editor?.focus()
            editor?.trigger('barra', 'editor.action.quickCommand', null)
          }}
        >
          Comandos
        </button>
      </span>
      <span>{session.encoding(path) === 'utf8' ? 'UTF-8' : 'Latin-1'}</span>
      <span>{model?.getEOL() === '\r\n' ? 'CRLF' : 'LF'}</span>
      <span>{model?.getLanguageId()}</span>
    </footer>
  )
}

/** Um editor só, que troca de arquivo sem perder o cursor, a rolagem e o desfazer de cada um. */
export function EditorPane({ session, tab, jumps }: EditorPaneProps): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null)
  const theme = useTheme()
  const { path } = tab

  useEffect(() => {
    const created = monaco.editor.create(container.current!, {
      model: null,
      automaticLayout: true,
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 13,
      lineHeight: 20,
      mouseWheelZoom: true,
      smoothScrolling: true,
      scrollBeyondLastLine: false,
      bracketPairColorization: { enabled: true },
      guides: { bracketPairs: 'active' },
      stickyScroll: { enabled: true },
      fixedOverflowWidgets: true,
      padding: { top: 8 },
      ariaLabel: 'Editor de código'
    })
    setEditor(created)
    return () => created.dispose()
  }, [])

  useEffect(() => applyEditorTheme(theme), [theme])

  useEffect(() => {
    const model = session.model(path)
    if (!editor || !model) return
    editor.setModel(model)
    editor.restoreViewState(session.view(path))
    return () => {
      // Ao renomear, o modelo antigo já foi descartado
      if (!model.isDisposed() && editor.getModel() === model)
        session.keepView(path, editor.saveViewState())
    }
  }, [editor, session, path])

  useEffect(() => {
    if (!editor) return
    if (session.takeFocus()) editor.focus()
    const place = session.takePlace(path)
    if (!place) return
    const { line, column, length } = place
    editor.setSelection(new monaco.Selection(line, column, line, column + length))
    editor.revealLineInCenter(line)
  }, [editor, session, path, jumps])

  return (
    <>
      {/* Os menus abrem fora do editor, e é esta classe do Monaco que dá cor a eles */}
      <div className="code-area monaco-component" ref={container} />
      <StatusBar editor={editor} session={session} path={path} />
    </>
  )
}
