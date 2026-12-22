import type { VariableState } from '../../../../shared/environments'

const LINE = /^\s*(?:export\s+)?([A-Za-z_][\w.-]*)\s*=\s*(.*)$/

/**
 * Nomes das variáveis de um arquivo .env e se têm valor. Um valor entre aspas pode ocupar
 * várias linhas, como uma chave privada; essas linhas não podem virar nomes de variáveis.
 */
export function readVariables(source: string): Record<string, VariableState> {
  const found: Record<string, VariableState> = {}
  const lines = source.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  for (let i = 0; i < lines.length; i++) {
    const match = LINE.exec(lines[i])
    if (!match) continue
    const [, name, raw] = match
    const quote = /^["'`]/.exec(raw)?.[0]
    let filled: boolean
    if (quote) {
      const start = i
      let text = raw.slice(1)
      let end = closing(text, quote)
      while (end < 0 && i + 1 < lines.length) {
        text += `\n${lines[++i]}`
        end = closing(text, quote)
      }
      // Aspas que nunca fecham são um erro de digitação, não o resto do arquivo
      if (end < 0) i = start
      filled = end < 0 || end > 0
    } else {
      filled = raw.replace(/(^|\s)#.*$/, '').trim() !== ''
    }
    // A última linha vale quando o nome se repete
    found[name] = filled ? 'filled' : 'empty'
  }
  return found
}

/** Posição da aspa que fecha o valor, sem contar as escapadas dentro de aspas duplas. */
function closing(text: string, quote: string): number {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\' && quote === '"') i++
    else if (text[i] === quote) return i
  }
  return -1
}

/** Acrescenta os nomes no fim, sem valor e sem tocar no que já existe. */
export function withVariables(source: string, names: string[]): string {
  const end = source.includes('\r\n') ? '\r\n' : '\n'
  const gap = source === '' || /[\r\n]$/.test(source) ? '' : end
  return names.map((name) => `${name}=${end}`).reduce((text, line) => text + line, source + gap)
}

export const isEnvironmentFile = (name: string): boolean => /^\.env(\.[\w.-]+)?$/.test(name)

const isTemplate = (name: string): boolean => /\.(example|sample|dist|template)$/.test(name)

/** Modelo primeiro, depois .env, e cada um seguido do que o completa. */
export function describeFiles(
  names: string[]
): { name: string; template: boolean; base: string | null }[] {
  return names
    .map((name) => {
      const base = name.endsWith('.local') ? name.slice(0, -'.local'.length) : null
      return {
        name,
        template: isTemplate(name),
        base: base && names.includes(base) ? base : null
      }
    })
    .sort((a, b) => Number(b.template) - Number(a.template) || a.name.localeCompare(b.name))
}
