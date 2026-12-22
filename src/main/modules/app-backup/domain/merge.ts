/** Junta duas listas. O que existe nas duas fica como está, a não ser que `replace` seja true. */
export function mergeBy<T>(
  current: T[],
  incoming: T[],
  key: (item: T) => string,
  replace: boolean
): T[] {
  const fresh = new Map(incoming.map((item) => [key(item), item]))
  const kept = current.map((item) => {
    const other = fresh.get(key(item))
    fresh.delete(key(item))
    return replace && other ? other : item
  })
  return [...kept, ...fresh.values()]
}

/** Quantos itens do arquivo já existem aqui. */
export function countBy<T>(
  current: T[],
  incoming: T[],
  key: (item: T) => string
): { total: number; existing: number } {
  const known = new Set(current.map(key))
  return {
    total: incoming.length,
    existing: incoming.filter((item) => known.has(key(item))).length
  }
}
