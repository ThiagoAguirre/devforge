import { MarkerType, type Edge, type Node } from '@xyflow/react'
import type { ArchitectureGraph, NodeKind } from '@shared/architecture'
import { layout } from './graph'

export type DiagramNode = Node<{ label: string; kind: NodeKind }, 'box'>

export const edgeOptions = {
  style: { stroke: '#8a8a90', strokeWidth: 1.5 },
  labelStyle: { fill: '#d8d8db', fontSize: 12 },
  labelBgStyle: { fill: '#0f0f11' },
  markerEnd: { type: MarkerType.ArrowClosed, color: '#8a8a90' }
}

export function toFlow(graph: ArchitectureGraph): { nodes: DiagramNode[]; edges: Edge[] } {
  const positions = layout(graph)
  return {
    nodes: graph.nodes.map((node) => ({
      id: node.id,
      type: 'box',
      position: positions.get(node.id)!,
      data: { label: node.label, kind: node.kind }
    })),
    edges: graph.edges.map((edge) => ({
      id: `${edge.from}>${edge.to}`,
      source: edge.from,
      target: edge.to,
      label: edge.label,
      ...edgeOptions
    }))
  }
}
