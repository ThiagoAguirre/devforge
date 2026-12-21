import { useCallback, useEffect, useRef, useState } from 'react'
import type { Result } from '@shared/types'

interface RemoteState<T> {
  data: T | null
  error: string | null
  loading: boolean
}

/**
 * Busca dados do processo principal ao montar e quando `load` muda.
 * Passe `load` com useCallback. Respostas atrasadas de um pedido antigo são ignoradas.
 */
export function useRemote<T>(
  load: () => Promise<Result<T>>,
  refreshMs?: number
): RemoteState<T> & { reload: () => Promise<void> } {
  const [state, setState] = useState<RemoteState<T>>({ data: null, error: null, loading: true })
  const latest = useRef(0)

  const reload = useCallback(async (): Promise<void> => {
    const ticket = ++latest.current
    setState((current) => ({ ...current, loading: true }))
    const result = await load()
    if (ticket !== latest.current) return
    setState((current) =>
      result.ok
        ? { data: result.value, error: null, loading: false }
        : { data: current.data, error: result.error, loading: false }
    )
  }, [load])

  useEffect(() => {
    const tickets = latest
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    // A próxima leitura só é agendada quando a atual termina
    const loop = async (): Promise<void> => {
      if (!document.hidden) await reload()
      if (refreshMs && !stopped) timer = setTimeout(loop, refreshMs)
    }
    timer = setTimeout(loop, 0)
    return () => {
      stopped = true
      tickets.current++
      clearTimeout(timer)
    }
  }, [reload, refreshMs])

  return { ...state, reload }
}

/** Executa uma ação da pessoa, com estado de espera e erro. */
export function useAction(): {
  busy: boolean
  error: string | null
  clear: () => void
  run: <T>(action: Promise<Result<T>>) => Promise<{ value: T } | null>
} {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = useCallback(async <T>(action: Promise<Result<T>>): Promise<{ value: T } | null> => {
    setBusy(true)
    setError(null)
    const result = await action
    setBusy(false)
    if (result.ok) return { value: result.value }
    setError(result.error)
    return null
  }, [])
  const clear = useCallback(() => setError(null), [])
  return { busy, error, clear, run }
}
