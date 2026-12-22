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

/** Comandos que apagam ou alteram uma tabela inteira merecem uma confirmação. */
export function isDangerous(text: string): boolean {
  const code = text
    .replace(/--.*$|\/\*[\s\S]*?\*\//gm, ' ')
    .replace(/'(?:[^']|'')*'/g, "''")
    .toLowerCase()
  return (
    /^\s*(drop|truncate)\b/.test(code) ||
    (/\b(delete\s+from|update)\s/.test(code) && !/\bwhere\b/.test(code))
  )
}
