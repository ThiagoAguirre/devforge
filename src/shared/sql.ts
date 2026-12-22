import type { DatabaseId } from './types'

/** Nome de tabela ou coluna entre aspas, para aceitar maiúsculas, espaços e palavras reservadas. */
export const quoteName = (name: string, kind: DatabaseId): string =>
  kind === 'mysql' ? `\`${name.replaceAll('`', '``')}\`` : `"${name.replaceAll('"', '""')}"`

export const tableName = (table: { schema: string; name: string }, kind: DatabaseId): string =>
  [table.schema, table.name]
    .filter(Boolean)
    .map((part) => quoteName(part, kind))
    .join('.')
