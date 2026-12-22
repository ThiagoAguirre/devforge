import {
  MarkerType,
  type Edge,
  type EdgeMarkerType,
  type InternalNode,
  type Node,
  type ReactFlowInstance
} from '@xyflow/react'
import type { DiagramEdge, DiagramNode, Drawing, Side } from '@shared/diagram'
import {
  byDepth,
  centerOf,
  nearestSides,
  rectOf,
  sizeOf,
  type Point,
  type Rect
} from '../modules/architecture/model/geometry'

export type FlowNode = Node<
  { node: DiagramNode },
  'part' | 'service' | 'actor' | 'usecase' | 'frame'
>
export type FlowEdge = Edge<{ edge: DiagramEdge }>
export type DiagramFlow = ReactFlowInstance<FlowNode, FlowEdge>

const color = 'var(--edge)'
const CLOSED = { type: MarkerType.ArrowClosed, color, width: 18, height: 18 }
const OPEN = { type: MarkerType.Arrow, color, width: 20, height: 20 }
/** Definida em Viewer.tsx */
export const TRIANGLE = 'triangulo-uml'

export function endOf(edge: DiagramEdge): 'arrow' | 'open' | 'triangle' | 'none' {
  if (!edge.relation) return 'arrow'
  if (edge.relation === 'association') return 'none'
  return edge.relation === 'generalization' ? 'triangle' : 'open'
}
export const isDashed = (edge: DiagramEdge): boolean =>
  edge.relation ? edge.relation === 'include' || edge.relation === 'extend' : !!edge.dashed
export const edgeText = (edge: DiagramEdge): string | undefined =>
  edge.relation === 'include' || edge.relation === 'extend'
    ? `«${edge.relation}»`
    : edge.label || undefined

const MARKERS: Record<ReturnType<typeof endOf>, EdgeMarkerType | undefined> = {
  arrow: CLOSED,
  open: OPEN,
  triangle: TRIANGLE,
  none: undefined
}

function typeOf(node: DiagramNode): NonNullable<FlowNode['type']> {
  // "group" é um tipo do React Flow, com estilo próprio
  if (node.kind === 'group') return 'frame'
  if (node.kind === 'actor' || node.kind === 'usecase') return node.kind
  // O tamanho padrão já separa os serviços da AWS das outras peças
  return sizeOf(node).height > 60 ? 'service' : 'part'
}

export function toFlow({ nodes, edges }: Drawing): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  return {
    nodes: byDepth(nodes).map((node) => {
      const parent = node.parent ? byId.get(node.parent) : undefined
      return {
        id: node.id,
        type: typeOf(node),
        // O React Flow guarda a posição dentro do grupo
        position: { x: node.x - (parent?.x ?? 0), y: node.y - (parent?.y ?? 0) },
        parentId: parent?.id,
        data: { node },
        ...(node.kind === 'group' ? sizeOf(node) : {})
      }
    }),
    edges: edges.flatMap((edge) => {
      const [from, to] = [byId.get(edge.from), byId.get(edge.to)]
      if (!from || !to) return []
      const [near, far] = nearestSides(rectOf(from), rectOf(to))
      return {
        id: edge.id,
        // Em UML as linhas são retas
        type: edge.relation ? 'straight' : 'default',
        source: edge.from,
        target: edge.to,
        sourceHandle: edge.fromSide ?? near,
        targetHandle: edge.toSide ?? far,
        label: edgeText(edge),
        labelBgPadding: [6, 3] as [number, number],
        labelBgBorderRadius: 4,
        markerEnd: MARKERS[endOf(edge)],
        style: isDashed(edge) ? { strokeDasharray: '6 5' } : undefined,
        data: { edge }
      }
    })
  }
}

/** Posição e tamanho de cada peça no desenho inteiro, como estão na tela. */
export function rectsOf(nodes: FlowNode[]): Map<string, Rect> {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const at = (node: FlowNode): Point => {
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    const base = parent ? at(parent) : { x: 0, y: 0 }
    return { x: base.x + node.position.x, y: base.y + node.position.y }
  }
  return new Map(
    nodes.map((node) => {
      const size = sizeOf(node.data.node)
      const { x, y } = at(node)
      return [
        node.id,
        {
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(node.width ?? node.measured?.width ?? size.width),
          height: Math.round(node.height ?? node.measured?.height ?? size.height)
        }
      ]
    })
  )
}

/** Ponto de onde a seta sai, já medido na tela. */
export function handlePoint(node: InternalNode<FlowNode>, side: Side): Point {
  const { positionAbsolute: at, handleBounds } = node.internals
  const handle = handleBounds?.source?.find((item) => item.id === side)
  if (!handle) return at
  const middle = centerOf(handle)
  return {
    x: at.x + (side === 'left' ? handle.x : side === 'right' ? handle.x + handle.width : middle.x),
    y: at.y + (side === 'top' ? handle.y : side === 'bottom' ? handle.y + handle.height : middle.y)
  }
}

/** Lugar livre perto do centro da área dada, para a peça nova não cobrir outra. */
export function freeSpot(center: Point, node: DiagramNode, others: DiagramNode[]): Point {
  const { width, height } = sizeOf(node)
  const spot = { x: Math.round(center.x - width / 2), y: Math.round(center.y - height / 2) }
  const rects = others.filter((item) => item.kind !== 'group' || node.kind === 'group').map(rectOf)
  const taken = (): boolean =>
    rects.some(
      (r) =>
        r.x < spot.x + width + 10 &&
        spot.x < r.x + r.width + 10 &&
        r.y < spot.y + height + 10 &&
        spot.y < r.y + r.height + 10
    )
  while (taken()) spot.y += 20
  return spot
}
