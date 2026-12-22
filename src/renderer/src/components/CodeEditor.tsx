import { useEffect, useRef } from 'react'
import { json } from '@codemirror/lang-json'
import { MySQL, PostgreSQL, sql } from '@codemirror/lang-sql'
import { Prec } from '@codemirror/state'
import { oneDarkHighlightStyle } from '@codemirror/theme-one-dark'
import { syntaxHighlighting } from '@codemirror/language'
import { EditorView, keymap } from '@codemirror/view'
import { basicSetup } from 'codemirror'
import type { DatabaseId } from '@shared/types'

const theme = EditorView.theme(
  {
    '&': { height: '100%', fontSize: '13px', backgroundColor: 'transparent', color: '#D8D8DB' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: "'JetBrains Mono', monospace", lineHeight: '1.6' },
    '.cm-content': { caretColor: '#FF4D5E' },
    '.cm-cursor': { borderLeftColor: '#FF4D5E' },
    '.cm-gutters': { backgroundColor: 'transparent', color: '#77777D', border: 'none' },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'rgba(255,255,255,0.04)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      { backgroundColor: 'rgba(215,24,42,0.35)' },
    '.cm-tooltip': { backgroundColor: '#17171A', border: '1px solid rgba(255,255,255,0.18)' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: '#8F1421' }
  },
  { dark: true }
)

interface CodeEditorProps {
  kind: DatabaseId
  value: string
  /** Tabelas e colunas para completar enquanto se digita */
  completion: Record<string, string[]>
  onChange: (value: string) => void
  /** Ctrl+Enter: recebe o trecho selecionado ou o texto todo */
  onRun: (text: string) => void
  /** Guarda como ler o trecho selecionado, para o botão de rodar */
  selectionRef: React.RefObject<() => string>
}

export function CodeEditor(props: CodeEditorProps): React.JSX.Element {
  const { kind, value, completion, onChange, onRun, selectionRef } = props
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const callbacks = useRef({ onChange, onRun, value })

  useEffect(() => {
    callbacks.current = { onChange, onRun, value }
  })

  useEffect(() => {
    const selected = (editor: EditorView): string => {
      const { from, to } = editor.state.selection.main
      return from === to ? editor.state.doc.toString() : editor.state.sliceDoc(from, to)
    }
    const editor = new EditorView({
      parent: container.current!,
      doc: callbacks.current.value,
      extensions: [
        Prec.highest(
          keymap.of([
            {
              key: 'Mod-Enter',
              run: (target) => {
                callbacks.current.onRun(selected(target))
                return true
              }
            }
          ])
        ),
        basicSetup,
        kind === 'mongo'
          ? json()
          : sql({ dialect: kind === 'mysql' ? MySQL : PostgreSQL, schema: completion }),
        theme,
        syntaxHighlighting(oneDarkHighlightStyle),
        EditorView.contentAttributes.of({ 'aria-label': 'Editor de consultas' }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && update.state.doc.toString() !== callbacks.current.value)
            callbacks.current.onChange(update.state.doc.toString())
        })
      ]
    })
    view.current = editor
    selectionRef.current = () => selected(editor)
    return () => editor.destroy()
  }, [kind, completion, selectionRef])

  // Texto trocado por fora, como ao clicar em uma tabela
  useEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== value) {
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } })
    }
  }, [value])

  return <div className="code-editor" ref={container} />
}
