const MAX_SHOWN = 50

/** Quanto o caminho combina com o que foi digitado; null quando falta alguma letra. */
function score(query: string, path: string): number | null {
  const text = path.toLowerCase()
  const name = text.slice(text.lastIndexOf('/') + 1)
  if (name === query) return 1000
  if (name.startsWith(query)) return 800 - name.length
  if (name.includes(query)) return 600 - name.length
  if (text.includes(query)) return 400 - text.length / 10
  // As letras na ordem, mesmo separadas: "usts" acha "usuario.ts"
  let at = -1
  let jumps = 0
  for (const letter of query) {
    const next = text.indexOf(letter, at + 1)
    if (next < 0) return null
    if (next !== at + 1) jumps++
    at = next
  }
  return 100 - jumps * 10 - text.length / 10
}

/** Os caminhos que combinam, do melhor para o pior. */
export function rankFiles(query: string, paths: string[]): string[] {
  const wanted = query.trim().toLowerCase().replaceAll('\\', '/').replace(/\s+/g, '')
  if (wanted === '') return paths.slice(0, MAX_SHOWN)
  return paths
    .map((path) => ({ path, points: score(wanted, path) }))
    .filter((item): item is { path: string; points: number } => item.points !== null)
    .sort((a, b) => b.points - a.points || a.path.length - b.path.length)
    .slice(0, MAX_SHOWN)
    .map((item) => item.path)
}
