import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import type { TerminalDataEvent, TerminalTarget } from '@shared/types'

interface TerminalViewProps {
  /** null só para terminais de containers */
  projectId: string | null
  target: TerminalTarget
}

/** Mostra um terminal, começando se preciso. Para trocar, monte de novo com outra `key`. */
export function TerminalView({ projectId, target }: TerminalViewProps): React.JSX.Element {
  const container = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const element = container.current!
    const api = window.devforge.terminal
    const terminal = new Terminal({
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: 13,
      lineHeight: 1.3,
      cursorBlink: true,
      theme: {
        background: '#0a0a0c',
        foreground: '#D8D8DB',
        cursor: '#FF4D5E',
        selectionBackground: 'rgba(215, 24, 42, 0.4)'
      }
    })
    const fit = new FitAddon()
    terminal.loadAddon(fit)
    terminal.open(element)

    let disposed = false
    let id: string | null = null
    let seen = 0
    const early: TerminalDataEvent[] = []
    const show = (event: TerminalDataEvent): void => {
      if (event.id !== id || event.offset <= seen) return
      seen = event.offset
      terminal.write(event.data)
    }
    // Escuta antes de abrir, para não perder o que chegar no meio do caminho
    const stopListening = api.onData((event) => (id ? show(event) : early.push(event)))

    const resize = (): void => {
      if (element.clientWidth === 0) return
      fit.fit()
      if (id) api.resize(id, terminal.cols, terminal.rows)
    }
    const observer = new ResizeObserver(resize)
    terminal.onData((data) => id && api.write(id, data))

    // Espera um instante: em desenvolvimento o React monta, desmonta e monta de novo
    const timer = setTimeout(async () => {
      const result = await api.open(projectId, target)
      if (disposed) return
      if (!result.ok) return setError(result.error)
      id = result.value.id
      seen = result.value.offset
      terminal.write(result.value.buffer)
      early.forEach(show)
      observer.observe(element)
      resize()
      terminal.focus()
    }, 0)

    return () => {
      disposed = true
      clearTimeout(timer)
      observer.disconnect()
      stopListening()
      terminal.dispose()
    }
  }, [projectId, target])

  return (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="terminal-body" ref={container} />
    </>
  )
}
