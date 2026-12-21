import { useState } from 'react'

const WIDTH = 900
const HEIGHT = 220
const PAD = { top: 12, right: 12, bottom: 24, left: 44 }

interface LineChartProps {
  label: string
  unit: string
  points: { time: string; value: number }[]
}

const hour = (time: string): string =>
  new Date(time).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

const format = (value: number, unit: string): string =>
  value.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + unit

/** Teto redondo para o eixo: 1, 2 ou 5 vezes uma potência de dez. */
function niceCeiling(value: number): number {
  if (value <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  return [1, 2, 5, 10].map((step) => step * power).find((step) => step >= value)!
}

export function LineChart({ label, unit, points }: LineChartProps): React.JSX.Element {
  const [hovered, setHovered] = useState<number | null>(null)
  const times = points.map((point) => Date.parse(point.time))
  const start = times[0]
  const span = times[times.length - 1] - start || 1
  const top = niceCeiling(Math.max(...points.map((point) => point.value)))
  const x = (i: number): number =>
    PAD.left + ((times[i] - start) / span) * (WIDTH - PAD.left - PAD.right)
  const y = (value: number): number =>
    HEIGHT - PAD.bottom - (value / top) * (HEIGHT - PAD.top - PAD.bottom)
  const path = points.map((point, i) => `${i ? 'L' : 'M'}${x(i)} ${y(point.value)}`).join('')
  const current = hovered === null ? null : points[hovered]

  const hover = (event: React.PointerEvent<SVGSVGElement>): void => {
    const box = event.currentTarget.getBoundingClientRect()
    const position = ((event.clientX - box.left) / box.width) * WIDTH
    const nearest = points.reduce(
      (best, _, i) => (Math.abs(x(i) - position) < Math.abs(x(best) - position) ? i : best),
      0
    )
    setHovered(nearest)
  }

  return (
    <figure className="chart">
      <figcaption>
        <strong>{label}</strong>
        <span>
          {current
            ? `${hour(current.time)} · ${format(current.value, unit)}`
            : 'Últimas 24 horas. Passe o mouse para ver os valores.'}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${label} nas últimas 24 horas`}
        onPointerMove={hover}
        onPointerLeave={() => setHovered(null)}
      >
        {[0, top / 2, top].map((value) => (
          <g key={value}>
            <line
              className="grid-line"
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={y(value)}
              y2={y(value)}
            />
            <text x={PAD.left - 8} y={y(value) + 4} textAnchor="end">
              {format(value, unit)}
            </text>
          </g>
        ))}
        <text x={PAD.left} y={HEIGHT - 6}>
          {hour(points[0].time)}
        </text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 6} textAnchor="end">
          {hour(points[points.length - 1].time)}
        </text>
        <path className="series" d={path} />
        {current && hovered !== null && (
          <>
            <line
              className="crosshair"
              x1={x(hovered)}
              x2={x(hovered)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
            />
            <circle className="marker" cx={x(hovered)} cy={y(current.value)} r={5} />
          </>
        )}
      </svg>
      <details>
        <summary>Ver em tabela</summary>
        <div className="table-scroll" tabIndex={0} aria-label={label}>
          <table>
            <thead>
              <tr>
                <th>Hora</th>
                <th>{label}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.time}>
                  <td>{hour(point.time)}</td>
                  <td>{format(point.value, unit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
