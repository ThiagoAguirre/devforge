import { createContext } from 'react'

export interface Naming {
  /** Peça com o nome aberto para edição */
  id: string | null
  finish: (id: string, label: string | null) => void
}
/** Sem edição, os nomes são só texto. */
export const NamingContext = createContext<Naming>({ id: null, finish: () => undefined })
