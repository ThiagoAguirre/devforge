import { useCallback, useState } from 'react'
import type { FavoriteQuery } from '@shared/database'
import { ErrorBox } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'

interface FavoritesProps {
  connectionId: string
  /** Consulta aberta agora */
  text: string
  onOpen: (text: string) => void
}

/** Consultas guardadas de uma conexão. */
export function Favorites({ connectionId, text, onOpen }: FavoritesProps): React.JSX.Element {
  const api = window.devforge.database
  const { data, error, reload } = useRemote(
    useCallback(() => api.favorites(connectionId), [api, connectionId])
  )
  const [name, setName] = useState<string | null>(null)
  const action = useAction()
  const list = data ?? []
  const current = list.find((item) => item.text === text)

  const save = async (favorites: FavoriteQuery[]): Promise<void> => {
    if (!(await action.run(api.saveFavorites(connectionId, favorites)))) return
    setName(null)
    await reload()
  }

  const add = async (): Promise<void> => {
    const title = name?.trim()
    if (!title) return
    const existing = list.find((item) => item.name === title)
    if (existing && !window.confirm(`Trocar a consulta guardada como "${title}" por esta?`)) return
    const favorite = { id: existing?.id ?? crypto.randomUUID(), name: title, text }
    const rest = list.filter((item) => item.id !== favorite.id)
    await save([...rest, favorite].sort((a, b) => a.name.localeCompare(b.name)))
  }

  return (
    <>
      {list.length > 0 && (
        <select
          aria-label="Consultas favoritas"
          value={current?.id ?? ''}
          onChange={(event) => {
            const favorite = list.find((item) => item.id === event.target.value)
            if (favorite) onOpen(favorite.text)
          }}
        >
          <option value="">Favoritas</option>
          {list.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      )}
      {current ? (
        <button
          className="text-button"
          disabled={action.busy}
          onClick={() => void save(list.filter((item) => item !== current))}
        >
          Tirar das favoritas
        </button>
      ) : name === null ? (
        <button
          className="button small"
          disabled={!data || !text.trim()}
          onClick={() => setName('')}
        >
          Favoritar
        </button>
      ) : (
        <form
          className="toolbar"
          onSubmit={(event) => {
            event.preventDefault()
            void add()
          }}
        >
          <input
            autoFocus
            aria-label="Nome da consulta"
            placeholder="Nome da consulta"
            maxLength={80}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setName(null)}
          />
          <button className="button small" disabled={action.busy || !name.trim()}>
            Guardar
          </button>
          <button type="button" className="text-button" onClick={() => setName(null)}>
            Cancelar
          </button>
        </form>
      )}
      <ErrorBox>{action.error ?? error}</ErrorBox>
    </>
  )
}
