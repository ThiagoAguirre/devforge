import type { QueryResult } from '@shared/database'

export function ResultTable({ result }: { result: QueryResult }): React.JSX.Element {
  const { columns, rows, truncated, affected, durationMs } = result
  const count =
    affected !== null
      ? `${affected} ${affected === 1 ? 'linha alterada' : 'linhas alteradas'}`
      : truncated
        ? `Primeiras ${rows.length} linhas; há mais no banco`
        : `${rows.length} ${rows.length === 1 ? 'linha' : 'linhas'}`

  return (
    <>
      <p className="result-info" role="status">
        {count} · {durationMs} ms
      </p>
      {columns.length > 0 && (
        <div className="table-scroll" tabIndex={0} aria-label="Resultado">
          <table>
            <thead>
              <tr>
                {columns.map((name, i) => (
                  <th key={i}>{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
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
