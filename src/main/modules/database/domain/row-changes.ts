import type { RowChange, RowValues } from '../../../../shared/database'
import { quoteName, tableName } from '../../../../shared/sql'
import type { DatabaseId } from '../../../../shared/types'
import { UserError } from '../../../core/errors'

export interface Statement {
  sql: string
  values: (string | null)[]
}

/** Monta o comando com os valores à parte, para nada digitado virar SQL. */
export function changeStatement(
  kind: Exclude<DatabaseId, 'mongo'>,
  table: { schema: string; name: string },
  change: RowChange
): Statement {
  const name = tableName(table, kind)
  const values: (string | null)[] = []
  const put = (value: string | null): string => {
    values.push(value)
    return kind === 'mysql' ? '?' : `$${values.length}`
  }
  const where = (key: RowValues): string => {
    const columns = Object.entries(key)
    // Sem chave, o comando alcançaria a tabela inteira
    if (columns.length === 0 || columns.some(([, value]) => value === null)) {
      throw new UserError('Esta tabela não tem uma chave primária para achar a linha certa.')
    }
    return columns
      .map(([column, value]) => `${quoteName(column, kind)} = ${put(value)}`)
      .join(' AND ')
  }

  if (change.type === 'delete') {
    return { sql: `DELETE FROM ${name} WHERE ${where(change.key)}`, values }
  }
  const columns = Object.entries(change.values)
  if (change.type === 'update') {
    if (columns.length === 0) throw new UserError('Não há nada para alterar nessa linha.')
    const set = columns.map(([column, value]) => `${quoteName(column, kind)} = ${put(value)}`)
    return { sql: `UPDATE ${name} SET ${set.join(', ')} WHERE ${where(change.key)}`, values }
  }
  if (columns.length === 0) {
    const empty = kind === 'mysql' ? '() VALUES ()' : 'DEFAULT VALUES'
    return { sql: `INSERT INTO ${name} ${empty}`, values }
  }
  const names = columns.map(([column]) => quoteName(column, kind)).join(', ')
  const marks = columns.map(([, value]) => put(value)).join(', ')
  return { sql: `INSERT INTO ${name} (${names}) VALUES (${marks})`, values }
}

export const lostRow = (): UserError =>
  new UserError('Uma das linhas mudou ou sumiu do banco. Nada foi salvo: atualize e tente de novo.')
