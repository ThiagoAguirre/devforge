import type { SchemaTable } from '@shared/database'
import type { DatabaseId } from '@shared/types'

function quote(name: string, kind: DatabaseId): string {
  if (/^[a-z_][a-z0-9_]*$/.test(name)) return name
  return kind === 'mysql' ? `\`${name.replaceAll('`', '``')}\`` : `"${name.replaceAll('"', '""')}"`
}

/** Consulta que mostra as primeiras linhas de uma tabela. */
export function browseQuery(table: SchemaTable, kind: DatabaseId): string {
  if (kind === 'mongo') {
    return JSON.stringify({ collection: table.name, filter: {} }, null, 2)
  }
  const isDefault = kind === 'postgres' && table.schema === 'public'
  const name = [...(isDefault ? [] : [table.schema]), table.name]
  return `SELECT *\nFROM ${name.map((part) => quote(part, kind)).join('.')}\nLIMIT 100;`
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
