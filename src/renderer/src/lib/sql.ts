import type { SchemaTable } from '../../../shared/database'
import type { DatabaseId } from '../../../shared/types'

function quote(name: string, kind: DatabaseId): string {
  return kind === 'mysql' ? `\`${name.replaceAll('`', '``')}\`` : `"${name.replaceAll('"', '""')}"`
}

/** Consulta que mostra as primeiras linhas de uma tabela. */
export function browseQuery(
  table: SchemaTable,
  kind: DatabaseId,
  page = 0,
  lookahead = false
): string {
  if (kind === 'mongo') {
    return JSON.stringify({ collection: table.name, filter: {} }, null, 2)
  }
  const name = [table.schema, table.name]
    .filter(Boolean)
    .map((part) => quote(part, kind))
    .join('.')
  const order = table.columns
    .filter((c) => c.primaryKey)
    .map((c) => quote(c.name, kind))
    .join(', ')
  return (
    'SELECT *\nFROM ' +
    name +
    (order ? '\nORDER BY ' + order : '') +
    '\nLIMIT ' +
    (lookahead ? 101 : 100) +
    ' OFFSET ' +
    page * 100 +
    ';'
  )
}

/** Troca textos e comentários por marcas neutras, para só sobrar a estrutura do comando. */
function skeleton(text: string, kind: DatabaseId): string {
  // No MySQL a barra invertida escapa aspas; no PostgreSQL, só em textos E'...'
  const literals =
    kind === 'mysql'
      ? /--\s.*|#.*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|''|[^'\\])*'|"(?:\\[\s\S]|""|[^"\\])*"|`(?:``|[^`])*`/g
      : /--.*|\/\*[\s\S]*?\*\/|\be'(?:\\[\s\S]|''|[^'\\])*'|'(?:''|[^'])*'|\$(\w*)\$[\s\S]*?\$\1\$|"(?:""|[^"])*"/gi
  return text
    .replace(literals, (part) => {
      if (/^(--|#|\/\*)/.test(part)) return ' '
      // Textos iguais continuam iguais, para reconhecer 'a' = 'a'
      const code = [...part].reduce((sum, char) => (sum * 31 + char.codePointAt(0)!) >>> 0, 7)
      return `texto_${code}`
    })
    .toLowerCase()
}

/** Mesmo tamanho do original, com o conteúdo dos parênteses apagado. Corta ao fechar o de fora. */
function outerLevel(code: string): string {
  let depth = 0
  let masked = ''
  for (const char of code) {
    if (char === ')' && --depth < 0) break
    masked += depth > 0 ? '_' : char
    if (char === '(') depth++
  }
  return masked
}

/** Separa por uma palavra, ignorando as que estão dentro de parênteses. */
function splitOuter(code: string, word: RegExp): string[] {
  const parts: string[] = []
  let start = 0
  for (const match of outerLevel(code).matchAll(word)) {
    parts.push(code.slice(start, match.index))
    start = match.index + match[0].length
  }
  return [...parts, code.slice(start)]
}

/** Condições como 1=1, true ou "id = id", que aceitam todas as linhas. */
function acceptsAll(condition: string): boolean {
  return splitOuter(condition, /\bor\b/g).some((option) =>
    splitOuter(option, /\band\b/g).every((item) => alwaysTrue(item.trim()))
  )
}

function alwaysTrue(condition: string): boolean {
  if (condition.startsWith('(') && outerLevel(condition.slice(1)).length === condition.length - 2) {
    return acceptsAll(condition.slice(1, -1))
  }
  const compared = /^(\S+?)\s*(=|<=|>=|<|>|<>|!=)\s*(\S+)$/.exec(condition)
  if (!compared) return /^(true|not\s+false|0*[1-9]\d*)$/.test(condition)
  const [, left, operator, right] = compared
  if (left === right) return ['=', '<=', '>='].includes(operator)
  if (!/^\d+$/.test(left) || !/^\d+$/.test(right)) return false
  const [a, b] = [Number(left), Number(right)]
  return {
    '=': a === b,
    '<=': a <= b,
    '>=': a >= b,
    '<': a < b,
    '>': a > b,
    '<>': a !== b,
    '!=': a !== b
  }[operator]!
}

function reachesWholeTable(command: string): boolean {
  const level = outerLevel(command)
  const where = /\bwhere\b/.exec(level)
  if (!where) return true
  const start = where.index + where[0].length
  const end = level.slice(start).search(/\b(?:returning|order\s+by|limit)\b/)
  return acceptsAll(command.slice(start, end < 0 ? level.length : start + end))
}

/** Comandos que apagam ou alteram uma tabela inteira merecem uma confirmação. */
export function isDangerous(text: string, kind: DatabaseId = 'postgres'): boolean {
  return skeleton(text, kind)
    .split(';')
    .some((statement) => {
      const code = statement.trim()
      if (/^(drop|truncate)\b/.test(code)) return true
      if (
        /^alter\s+table\b/.test(code) &&
        /\bdrop\s+(?!not\s+null|default|identity|expression|constraint|index|key|check|foreign|primary)/.test(
          code
        )
      )
        return true
      // Só vale onde um comando pode começar: evita FOR UPDATE e ON UPDATE CASCADE
      const commands = /(?:^|[()]|\banalyze\b)\s*(?:delete|update)\s/g
      return [...code.matchAll(commands)].some((match) =>
        reachesWholeTable(code.slice(match.index + match[0].length))
      )
    })
}
