import { useCallback, useEffect, useRef, useState } from 'react'

const LIMIT = 100
/** Mudanças iguais e seguidas, como digitar um nome, viram um passo só. */
const MERGE_MS = 800

export interface History<T> {
  past: T[]
  future: T[]
  last?: { tag: string; at: number }
}

export function record<T>(
  history: History<T>,
  current: T,
  tag?: string,
  now = Date.now()
): History<T> {
  const { last, past } = history
  const merge = tag !== undefined && last?.tag === tag && now - last.at < MERGE_MS
  return {
    past: merge ? past : [...past, current].slice(-LIMIT),
    future: [],
    last: tag === undefined ? undefined : { tag, at: now }
  }
}

export function undo<T>(history: History<T>, current: T): { history: History<T>; value: T } | null {
  const { past, future } = history
  if (past.length === 0) return null
  return {
    history: { past: past.slice(0, -1), future: [current, ...future] },
    value: past[past.length - 1]
  }
}

export function redo<T>(history: History<T>, current: T): { history: History<T>; value: T } | null {
  const { past, future } = history
  if (future.length === 0) return null
  return { history: { past: [...past, current], future: future.slice(1) }, value: future[0] }
}

export const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest('input, textarea, [contenteditable]') !== null

/** Desfazer e refazer, com Ctrl+Z, Ctrl+Y e Ctrl+Shift+Z. `restore` coloca o valor de volta na tela. */
export function useHistory<T>(
  current: T,
  restore: (value: T) => void
): {
  record: (tag?: string) => void
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
} {
  const [history, setHistory] = useState<History<T>>({ past: [], future: [] })
  const latest = useRef({ history, current, restore })
  useEffect(() => {
    latest.current = { history, current, restore }
  })

  const step = useCallback((move: typeof undo): void => {
    const { history, current, restore } = latest.current
    const next = move(history, current)
    if (!next) return
    setHistory(next.history)
    restore(next.value)
  }, [])
  const back = useCallback(() => step(undo), [step])
  const forward = useCallback(() => step(redo), [step])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || isTyping(event.target)) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      if (key === 'y' || event.shiftKey) forward()
      else back()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [back, forward])

  return {
    record: useCallback((tag) => {
      const { current } = latest.current
      setHistory((value) => record(value, current, tag))
    }, []),
    undo: back,
    redo: forward,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0
  }
}
