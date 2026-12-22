import { useState } from 'react'
import type { QueryResult } from '@shared/database'

export function ResultTable({ result }: { result: QueryResult }): React.JSX.Element {
  const { columns, rows, truncated, affected, durationMs } = result
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<{ index: number; asc: boolean } | null>(null)
  const term = search.trim().toLowerCase()
  const filtered = rows.filter(
    (row) => !term || row.some((cell) => (cell ?? 'NULL').toLowerCase().includes(term))
  )
  if (order) {
    const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })
    filtered.sort(
      (a, b) => collator.compare(a[order.index] ?? '', b[order.index] ?? '') * (order.asc ? 1 : -1)
    )
  }
  const download = (json = false): void => {
    const cell = (value: string | null): string => {
      if (value === null) return ''
      const safe =
        /^[\s\uFEFF]*[=+@-]/.test(value) && !/^-[0-9]+(\.\d+)?$/.test(value) ? "'" + value : value
      return '"' + safe.replaceAll('"', '""') + '"'
    }
    const csv = [columns, ...filtered].map((row) => row.map(cell).join(',')).join('\r\n')
    const url = URL.createObjectURL(
      json
        ? new Blob([JSON.stringify({ columns, rows: filtered }, null, 2)], {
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

  return (
    <>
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
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} title={cell ?? undefined} className={cell === null ? 'null' : ''}>
                      {cell ?? 'NULL'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
