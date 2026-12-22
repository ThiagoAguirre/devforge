import dagre from '@dagrejs/dagre'
import type { ArchitectureGraph } from '../../../../../shared/architecture'
import type { DiagramNode, Drawing } from '../../../../../shared/diagram'
import { serviceOf } from '../services'
import { ancestorsOf, GROUP_PADDING, sizeOf, type Point, type Size } from './geometry'

export type Direction = 'TB' | 'LR'

/**
 * Organiza o desenho em camadas. Cada grupo é organizado por dentro e depois entra
 * como uma caixa só no nível de cima, então grupos vizinhos nunca se cruzam.
 */
export function arrange(drawing: Drawing, direction: Direction = 'TB'): Drawing {
  const { nodes, edges } = drawing
  const parentOf = new Map(nodes.map((node) => [node.id, node.parent]))
  const path = new Map(nodes.map((node) => [node.id, [node.id, ...ancestorsOf(nodes, node.id)]]))
  const size = new Map<string, Size>()
  const inside = new Map<string, Point>()

  const place = (group: string | undefined): Size => {
    const children = nodes.filter((node) => node.parent === group)
    for (const child of children) {
      size.set(child.id, child.kind === 'group' ? place(child.id) : sizeOf(child))
    }
    if (children.length === 0) return { width: 220, height: 130 }

    const g = new dagre.graphlib.Graph()
    const wide = direction === 'LR'
    g.setGraph({ rankdir: direction, nodesep: wide ? 26 : 40, ranksep: wide ? 110 : 70 })
    g.setDefaultEdgeLabel(() => ({}))
    for (const child of children) g.setNode(child.id, { ...size.get(child.id)! })
    // A ligação de uma peça lá de dentro conta como ligação do grupo neste nível
    const here = (id: string): string | undefined =>
      path.get(id)?.find((item) => parentOf.get(item) === group)
    for (const edge of edges) {
      const [from, to] = [here(edge.from), here(edge.to)]
      if (from && to && from !== to) g.setEdge(from, to)
    }
    dagre.layout(g)

    const boxes = children.map((child) => {
      const { x, y } = g.node(child.id)
      const { width, height } = size.get(child.id)!
      return { id: child.id, x: x - width / 2, y: y - height / 2, width, height }
    })
    const left = Math.min(...boxes.map((box) => box.x))
    const top = Math.min(...boxes.map((box) => box.y))
    const pad = group === undefined ? { side: 0, top: 0 } : GROUP_PADDING
    for (const box of boxes) {
      inside.set(box.id, { x: box.x - left + pad.side, y: box.y - top + pad.top })
    }
    return {
      width: Math.max(...boxes.map((box) => box.x + box.width)) - left + pad.side * 2,
      height: Math.max(...boxes.map((box) => box.y + box.height)) - top + pad.top + pad.side
    }
  }
  place(undefined)

  return {
    nodes: nodes.map((node) => {
      const points = path.get(node.id)!.map((id) => inside.get(id)!)
      const moved = {
        ...node,
        x: Math.round(points.reduce((sum, point) => sum + point.x, 0)),
        y: Math.round(points.reduce((sum, point) => sum + point.y, 0))
      }
      if (node.kind !== 'group') return moved
      const { width, height } = size.get(node.id)!
      return { ...moved, width: Math.round(width), height: Math.round(height) }
    }),
    // Os lados escolhidos valiam para as posições antigas
    edges: edges.map((edge) => ({ ...edge, fromSide: undefined, toSide: undefined }))
  }
}

/** Desenho novo a partir de um grafo simples: modelos, projeto detectado ou IA. */
export function fromGraph(graph: ArchitectureGraph): Drawing {
  const nodes: DiagramNode[] = graph.nodes.map((node) => ({
    id: node.id,
    label: node.label,
    kind: node.kind,
    service: serviceOf(node)?.id,
    x: node.position?.x ?? 0,
    y: node.position?.y ?? 0
  }))
  const drawing: Drawing = {
    nodes,
    edges: graph.edges.map((edge, i) => ({ id: `l${i}`, ...edge }))
  }
  return graph.nodes.every((node) => node.position) ? drawing : arrange(drawing)
}
