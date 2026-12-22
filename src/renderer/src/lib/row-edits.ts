import type { RowChange, RowValues, SchemaTable } from '../../../shared/database'

/** O que a pessoa mudou na tabela e ainda não salvou. As linhas são as do resultado. */
export interface RowEdits {
  changed: Record<number, RowValues>
  removed: number[]
  added: RowValues[]
}

export const NO_EDITS: RowEdits = { changed: {}, removed: [], added: [] }

/** O servidor corta textos maiores que isso; salvar de volta perderia o resto */
const CUT_LENGTH = 10_000

const BINARY = /bytea|blob|binary|^bit|geometry|point|polygon|linestring/i

export const isEditable = (table: SchemaTable, column: string, value: string | null): boolean => {
  const type = table.columns.find((item) => item.name === column)?.type
  return type !== undefined && !BINARY.test(type) && (value?.length ?? 0) <= CUT_LENGTH
}

export const keyColumns = (table: SchemaTable): string[] =>
  table.columns.filter((column) => column.primaryKey).map((column) => column.name)

export function changeCell(
  edits: RowEdits,
  row: number,
  column: string,
  value: string | null,
  original: string | null
): RowEdits {
  const values = { ...edits.changed[row] }
  // Voltar ao valor de antes desfaz a alteração
  if (value === original) delete values[column]
  else values[column] = value
  const changed = { ...edits.changed, [row]: values }
  if (Object.keys(values).length === 0) delete changed[row]
  return { ...edits, changed }
}

export const countEdits = ({ changed, removed, added }: RowEdits): number =>
  Object.keys(changed).filter((row) => !removed.includes(Number(row))).length +
  removed.length +
  added.length

/** Remove primeiro e acrescenta por último, para dar para trocar uma linha por outra igual. */
export function toChanges(
  edits: RowEdits,
  table: SchemaTable,
  columns: string[],
  rows: (string | null)[][]
): RowChange[] {
  const key = (row: number): RowValues =>
    Object.fromEntries(keyColumns(table).map((name) => [name, rows[row][columns.indexOf(name)]]))
  return [
    ...edits.removed.map((row): RowChange => ({ type: 'delete', key: key(row) })),
    ...Object.entries(edits.changed)
      .filter(([row]) => !edits.removed.includes(Number(row)))
      .map(([row, values]): RowChange => ({ type: 'update', key: key(Number(row)), values })),
    ...edits.added.map((values): RowChange => ({ type: 'insert', values }))
  ]
}
