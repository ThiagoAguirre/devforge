export function matches(query: string, ...fields: unknown[]): boolean {
  const normalize = (text: string): string =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const haystack = normalize(fields.join(' '))
  return normalize(query.trim())
    .split(/\s+/)
    .every((term) => haystack.includes(term))
}
