import type { Drawing } from '@shared/diagram'
import { groupIcon, kindPath, serviceIcon } from './icons'
import { boundsOf, centerOf, rectOf } from './model/geometry'
import { GROUPS } from './model/groups'

/** Miniatura do desenho para a lista, leve o bastante para mostrar muitas de uma vez. */
export function Thumb({ drawing: { nodes, edges } }: { drawing: Drawing }): React.JSX.Element {
  if (nodes.length === 0) return <div className="thumb empty-thumb">Em branco</div>
  const rects = new Map(nodes.map((node) => [node.id, rectOf(node)]))
  const area = boundsOf([...rects.values()])
  const box = [area.x - 20, area.y - 20, area.width + 40, area.height + 40].join(' ')
  const groups = nodes.filter((node) => node.kind === 'group')
  return (
    <svg className="thumb" viewBox={box} aria-hidden="true">
      {groups.map((node) => {
        const { color, dashed } = GROUPS[node.group ?? 'generic']
        const icon = groupIcon(node.group ?? 'generic')
        const r = rects.get(node.id)!
        return (
          <g key={node.id}>
            <rect
              className="group"
              {...r}
              style={{ stroke: color }}
              strokeDasharray={dashed ? '10 7' : undefined}
            />
            {icon && <image href={icon} x={r.x} y={r.y} width={34} height={34} />}
          </g>
        )
      })}
      {edges.map((edge) => {
        const [from, to] = [rects.get(edge.from), rects.get(edge.to)]
        if (!from || !to) return null
        const [a, b] = [centerOf(from), centerOf(to)]
        return <line key={edge.id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
      })}
      {nodes.map((node) => {
        if (node.kind === 'group') return null
        const r = rects.get(node.id)!
        const center = centerOf(r)
        const icon = serviceIcon(node)
        if (icon && node.kind !== 'usecase' && node.kind !== 'actor') {
          return (
            <image
              key={node.id}
              href={icon}
              x={center.x - 32}
              y={center.y - 32}
              width={64}
              height={64}
            />
          )
        }
        return (
          <g key={node.id}>
            {node.kind === 'usecase' ? (
              <ellipse cx={center.x} cy={center.y} rx={r.width / 2} ry={r.height / 2} />
            ) : (
              <rect {...r} rx={12} />
            )}
            <path
              d={kindPath(node.kind)}
              transform={`translate(${center.x - 19} ${center.y - 19}) scale(1.6)`}
            />
          </g>
        )
      })}
    </svg>
  )
}
