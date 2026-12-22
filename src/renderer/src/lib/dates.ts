const relative = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' })
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 86_400],
  ['month', 30 * 86_400],
  ['week', 7 * 86_400],
  ['day', 86_400],
  ['hour', 3600],
  ['minute', 60]
]

/** "há 3 dias". Um relógio adiantado no servidor não vira uma data no futuro. */
export function relativeDate(iso: string, now = Date.now()): string {
  const seconds = Math.min(0, (Date.parse(iso) - now) / 1000)
  for (const [unit, size] of UNITS) {
    if (-seconds >= size) return relative.format(Math.ceil(seconds / size), unit)
  }
  return 'agora'
}

export const fullDate = (iso: string): string =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })
