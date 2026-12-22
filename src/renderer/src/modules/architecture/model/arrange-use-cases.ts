import type { DiagramNode, Drawing } from '../../../../../shared/diagram'
import { arrange } from './arrange'
import { GROUP_PADDING, sizeOf } from './geometry'

const ACTOR_STEP = 140
const CASE_STEP = 108
/** Entre as colunas cabem as etiquetas «include» e «extend» */
const GAP = 150

/**
 * Desenho clássico de caso de uso: sistema no meio, quem usa à esquerda e quem apoia à
 * direita. Dentro, os casos ligados a quem usa vêm primeiro, e os incluídos ao lado.
 */
export function arrangeUseCases(drawing: Drawing): Drawing {
  const { nodes, edges } = drawing
  const systems = nodes.filter((node) => node.kind === 'group')
  const actors = nodes.filter((node) => node.kind === 'actor')
  const cases = nodes.filter((node) => node.kind === 'usecase')
  const simple =
    systems.length <= 1 &&
    cases.length > 0 &&
    actors.length + cases.length + systems.length === nodes.length &&
    actors.every((node) => !node.parent) &&
    cases.every((node) => node.parent === systems[0]?.id)
  if (!simple) return arrange(drawing, 'LR')

  const kind = new Map(nodes.map((node) => [node.id, node.kind]))
  const between = (from: string, to: string): boolean =>
    kind.get(from) === 'actor' && kind.get(to) === 'usecase'
  // Um ator só chamado pelo sistema, como a operadora de pagamento, fica à direita
  const starts = new Set(edges.filter((e) => between(e.from, e.to)).map((e) => e.from))
  const called = new Set(edges.filter((e) => between(e.to, e.from)).map((e) => e.to))
  const right = actors.filter((node) => called.has(node.id) && !starts.has(node.id))
  const left = actors.filter((node) => !right.includes(node))

  const neighbors = (id: string): string[] =>
    edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []))
  const leftIds = new Set(left.map((node) => node.id))
  const direct = cases.filter((node) => neighbors(node.id).some((id) => leftIds.has(id)))
  const [first, second] = direct.length
    ? [direct, cases.filter((node) => !direct.includes(node))]
    : [cases, []]

  /** Altura do centro de cada peça já colocada */
  const at = new Map<string, number>()
  left.forEach((node, i) => at.set(node.id, i * ACTOR_STEP))
  const settle = (column: DiagramNode[], step: number): void => {
    const wish = (node: DiagramNode): number => {
      const known = neighbors(node.id).flatMap((id) => at.get(id) ?? [])
      return known.length ? known.reduce((sum, y) => sum + y, 0) / known.length : Infinity
    }
    const sorted = column.map((node) => ({ node, y: wish(node) })).sort((a, b) => a.y - b.y)
    let last = -Infinity
    const placed = sorted.map(({ node, y }) => {
      last = Number.isFinite(y) ? Math.max(y, last + step) : Number.isFinite(last) ? last + step : 0
      return { node, y: last }
    })
    // Quem foi empurrado para baixo puxa a coluna inteira de volta para o meio
    const wished = sorted.filter((item) => Number.isFinite(item.y))
    const mean = (list: { y: number }[]): number =>
      list.reduce((sum, item) => sum + item.y, 0) / Math.max(1, list.length)
    const back = wished.length ? mean(placed.slice(0, wished.length)) - mean(wished) : 0
    for (const { node, y } of placed) at.set(node.id, y - back)
  }
  settle(first, CASE_STEP)
  left.forEach((node) => at.delete(node.id))
  settle(left, ACTOR_STEP)
  settle(second, CASE_STEP)
  settle(right, ACTOR_STEP)

  const width = sizeOf(cases[0]).width
  const actorWidth = actors[0] ? sizeOf(actors[0]).width : 0
  const inner = left.length ? actorWidth + GAP * 0.7 + GROUP_PADDING.side : GROUP_PADDING.side
  const columns: [DiagramNode[], number][] = [
    [left, 0],
    [first, inner],
    [second, inner + width + GAP]
  ]
  const end = inner + width + (second.length ? GAP + width : 0) + GROUP_PADDING.side
  columns.push([right, end + GAP * 0.7])

  const middles = [...cases].map((node) => at.get(node.id)!)
  const half = sizeOf(cases[0]).height / 2
  const top = Math.min(...middles) - half - GROUP_PADDING.top
  const bottom = Math.max(...middles) + half + GROUP_PADDING.side
  const x = new Map(columns.flatMap(([list, at]) => list.map((node) => [node.id, at] as const)))
  return {
    nodes: nodes.map((node) => {
      if (node.kind === 'group') {
        const start = inner - GROUP_PADDING.side
        return {
          ...node,
          x: Math.round(start),
          y: Math.round(top),
          width: Math.round(end - start),
          height: Math.round(bottom - top)
        }
      }
      const y = at.get(node.id)! - sizeOf(node).height / 2
      return { ...node, x: Math.round(x.get(node.id)!), y: Math.round(y) }
    }),
    edges: edges.map((edge) => ({ ...edge, fromSide: undefined, toSide: undefined }))
  }
}
