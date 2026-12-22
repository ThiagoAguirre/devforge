import { useState } from 'react'
import type { QueryResult, SchemaTable } from '@shared/database'
import {
  changeCell,
  countEdits,
  isEditable,
  keyColumns,
  NO_EDITS,
  type RowEdits
} from '../../lib/row-edits'
import { EditableCell } from './EditableCell'

interface ResultTableProps {
  result: QueryResult
  /** Só quando o resultado são as linhas de uma tabela que pode ser alterada */
  editing?: {
    table: SchemaTable
    edits: RowEdits
    busy: boolean
    onChange: (edits: RowEdits) => void
    onSave: () => void
  }
}

export function ResultTable({ result, editing }: ResultTableProps): React.JSX.Element {
  const { columns, rows, truncated, affected, durationMs } = result
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<{ index: number; asc: boolean } | null>(null)
  const term = search.trim().toLowerCase()
  // O número da linha no resultado acompanha a linha, para as alterações acharem a certa
  const filtered = rows
    .map((cells, index) => ({ cells, index }))
    .filter(
      ({ cells: row }) => !term || row.some((cell) => (cell ?? 'NULL').toLowerCase().includes(term))
    )
  if (order) {
    const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
    filtered.sort(
      (a, b) =>
        collator.compare(a.cells[order.index] ?? '', b.cells[order.index] ?? '') *
        (order.asc ? 1 : -1)
    )
  }
  const download = (json = false): void => {
    const cell = (value: string | null): string => {
      if (value === null) return ''
      const safe =
        /^[\s\uFEFF]*[=+@-]/.test(value) && !/^-[0-9]+(\.\d+)?$/.test(value) ? "'" + value : value
      return '"' + safe.replaceAll('"', '""') + '"'
    }
    const csv = [columns, ...filtered.map((row) => row.cells)]
      .map((row) => row.map(cell).join(','))
      .join('\r\n')
    const url = URL.createObjectURL(
      json
        ? new Blob([JSON.stringify({ columns, rows: filtered.map((row) => row.cells) }, null, 2)], {
            type: 'application/json'
          })
        : new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' })
    )
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = json ? 'resultado.json' : 'resultado.csv'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  const count =
    affected !== null
      ? `${affected} ${affected === 1 ? 'linha alterada' : 'linhas alteradas'}`
      : truncated
        ? `Primeiras ${rows.length} linhas; há mais no banco`
        : `${rows.length} ${rows.length === 1 ? 'linha' : 'linhas'}`

  const hasKey = editing ? keyColumns(editing.table).length > 0 : false
  const pending = editing ? countEdits(editing.edits) : 0
  const change = (part: Partial<RowEdits>): void => editing?.onChange({ ...editing.edits, ...part })

  return (
    <>
      {editing && (
        <div className="toolbar">
          <button
            className="button small"
            disabled={editing.busy}
            onClick={() => change({ added: [...editing.edits.added, {}] })}
          >
            Nova linha
          </button>
          {pending > 0 && (
            <>
              <button
                className="button small primary"
                disabled={editing.busy}
                onClick={editing.onSave}
              >
                Salvar {pending} {pending === 1 ? 'alteração' : 'alterações'}
              </button>
              <button
                className="button small"
                disabled={editing.busy}
                onClick={() => editing.onChange(NO_EDITS)}
              >
                Descartar
              </button>
            </>
          )}
          <span className="hint">
            {hasKey
              ? 'Dois cliques em uma célula para editar. Nada muda no banco até salvar.'
              : 'Sem chave primária, só dá para acrescentar linhas nesta tabela.'}
          </span>
        </div>
      )}
      <div className="toolbar">
        <p className="result-info" role="status">
          {term ? filtered.length + ' de ' : ''}
          {count} · {durationMs} ms
        </p>
        {columns.length > 0 && (
          <>
            <input
              type="search"
              aria-label="Filtrar resultado"
              placeholder="Filtrar resultado"
              className="grow"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="button small" disabled={!filtered.length} onClick={() => download()}>
              CSV
            </button>
            <button
              className="button small"
              disabled={!filtered.length}
              onClick={() => download(true)}
            >
              JSON
            </button>
          </>
        )}
      </div>
      {columns.length > 0 && (
        <div className="table-scroll" tabIndex={0} aria-label="Resultado">
          <table>
            <thead>
              <tr>
                {columns.map((name, i) => (
                  <th
                    key={i}
                    aria-sort={
                      order?.index === i ? (order.asc ? 'ascending' : 'descending') : 'none'
                    }
                  >
                    <button
                      onClick={() => setOrder({ index: i, asc: order?.index !== i || !order.asc })}
                    >
                      {name} {order?.index === i ? (order.asc ? '↑' : '↓') : '↕'}
                    </button>
                  </th>
                ))}
                {editing && <th aria-label="Ações" />}
              </tr>
            </thead>
            <tbody>
              {editing?.edits.added.map((values, i) => (
                <tr key={`nova-${i}`} className="added">
                  {columns.map((name) => (
                    <EditableCell
                      key={name}
                      label={`${name}, linha nova ${i + 1}`}
                      value={values[name] ?? null}
                      changed={name in values}
                      empty={name in values ? 'NULL' : 'padrão'}
                      onChange={(value) =>
                        change({
                          added: editing.edits.added.map((item, at) =>
                            at === i ? { ...item, [name]: value } : item
                          )
                        })
                      }
                    />
                  ))}
                  <td>
                    <button
                      className="text-button"
                      onClick={() =>
                        change({ added: editing.edits.added.filter((_, at) => at !== i) })
                      }
                    >
                      Descartar
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.map(({ cells, index }) => {
                const removed = editing?.edits.removed.includes(index) ?? false
                return (
                  <tr key={index} className={removed ? 'removed' : ''}>
                    {cells.map((cell, j) => {
                      const name = columns[j]
                      if (
                        !editing ||
                        !hasKey ||
                        removed ||
                        !isEditable(editing.table, name, cell)
                      ) {
                        return (
                          <td
                            key={j}
                            title={cell ?? undefined}
                            className={cell === null ? 'null' : ''}
                          >
                            {cell ?? 'NULL'}
                          </td>
                        )
                      }
                      const values = editing.edits.changed[index] ?? {}
                      return (
                        <EditableCell
                          key={j}
                          label={`${name}, linha ${index + 1}`}
                          value={name in values ? values[name] : cell}
                          changed={name in values}
                          onChange={(value) =>
                            editing.onChange(changeCell(editing.edits, index, name, value, cell))
                          }
                        />
                      )
                    })}
                    {editing && hasKey && (
                      <td>
                        <button
                          className="text-button"
                          aria-label={`${removed ? 'Manter' : 'Remover'} linha ${index + 1}`}
                          onClick={() =>
                            change({
                              removed: removed
                                ? editing.edits.removed.filter((item) => item !== index)
                                : [...editing.edits.removed, index]
                            })
                          }
                        >
                          {removed ? 'Manter' : 'Remover'}
                        </button>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
