import dagre from '@dagrejs/dagre'
import { NODE_KINDS, type ArchitectureGraph, type GraphNode } from '@shared/architecture'
import { serviceOf } from '../modules/architecture/services'

export const NODE_WIDTH = 170
export const NODE_HEIGHT = 58
/** Serviço da AWS: ícone grande com o nome embaixo */
export const SERVICE_HEIGHT = 92

const heightOf = (node: GraphNode): number => (serviceOf(node) ? SERVICE_HEIGHT : NODE_HEIGHT)

/** Posição de cada caixa: a escolhida pela pessoa ou, na falta dela, organizada em camadas. */
export function layout(graph: ArchitectureGraph): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph()
  g.setGraph({ rankdir: 'TB', nodesep: 40, ranksep: 70 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const node of graph.nodes) {
    g.setNode(node.id, { width: NODE_WIDTH, height: heightOf(node) })
  }
  for (const edge of graph.edges) g.setEdge(edge.from, edge.to)
  dagre.layout(g)
  return new Map(
    graph.nodes.map((node) => {
      const { x, y } = g.node(node.id)
      return [node.id, node.position ?? { x: x - NODE_WIDTH / 2, y: y - heightOf(node) / 2 }]
    })
  )
}

export const kindLabel = (kind: string): string =>
  NODE_KINDS.find((item) => item.id === kind)?.label ?? kind

export function toMermaid(graph: ArchitectureGraph): string {
  const ids = new Map(graph.nodes.map((node, i) => [node.id, `n${i}`]))
  const safe = (text: string): string => text.replaceAll('"', '#quot;')
  return [
    'flowchart TD',
    ...graph.nodes.map((node) => {
      const [open, close] = node.kind === 'database' ? ['[(', ')]'] : ['[', ']']
      return `  ${ids.get(node.id)}${open}"${safe(node.label)}"${close}`
    }),
    ...graph.edges.map(
      (edge) =>
        `  ${ids.get(edge.from)} -->${edge.label ? `|"${safe(edge.label)}"|` : ''} ${ids.get(edge.to)}`
    )
  ].join('\n')
}
