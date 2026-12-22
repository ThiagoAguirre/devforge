import { MarkerType, type Edge, type Node, type ReactFlowInstance } from '@xyflow/react'
import type { ArchitectureGraph, NodeKind } from '@shared/architecture'
import { layout, NODE_WIDTH, SERVICE_HEIGHT } from './graph'

export type DiagramNode = Node<{ label: string; kind: NodeKind; service?: string }, 'box'>
export type DiagramFlow = ReactFlowInstance<DiagramNode, Edge>

// As outras cores das setas vêm do tema, em main.css
export const edgeOptions = {
  markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--edge)' }
}

export const edgeId = (from: string, to: string): string => `${from}>${to}`

export function toFlow(graph: ArchitectureGraph): { nodes: DiagramNode[]; edges: Edge[] } {
  const positions = layout(graph)
  return {
    nodes: graph.nodes.map((node) => ({
      id: node.id,
      type: 'box',
      position: positions.get(node.id)!,
      data: { label: node.label, kind: node.kind, service: node.service }
    })),
    edges: graph.edges.map((edge) => ({
      id: edgeId(edge.from, edge.to),
      source: edge.from,
      target: edge.to,
      label: edge.label,
      ...edgeOptions
    }))
  }
}

/** Lugar livre perto do centro do que está à vista, para a caixa nova aparecer sem mexer no zoom. */
export function freeSpot(
  flow: DiagramFlow,
  view: DOMRect,
  nodes: { position?: { x: number; y: number } }[]
): { x: number; y: number } {
  const center = flow.screenToFlowPosition({
    x: view.x + view.width / 2,
    y: view.y + view.height / 2
  })
  const spot = { x: center.x - NODE_WIDTH / 2, y: center.y - SERVICE_HEIGHT / 2 }
  const taken = (): boolean =>
    nodes.some(
      ({ position }) =>
        position &&
        Math.abs(position.x - spot.x) < NODE_WIDTH + 10 &&
        Math.abs(position.y - spot.y) < SERVICE_HEIGHT + 10
    )
  while (taken()) spot.y += 20
  return spot
}
