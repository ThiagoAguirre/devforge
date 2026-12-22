export type NodeKind = 'client' | 'service' | 'module' | 'database' | 'queue' | 'cache' | 'external'

export const NODE_KINDS: { id: NodeKind; label: string }[] = [
  { id: 'client', label: 'Cliente' },
  { id: 'service', label: 'Serviço' },
  { id: 'module', label: 'Módulo' },
  { id: 'database', label: 'Banco' },
  { id: 'queue', label: 'Fila ou eventos' },
  { id: 'cache', label: 'Cache' },
  { id: 'external', label: 'Sistema externo' }
]

export interface GraphNode {
  id: string
  label: string
  kind: NodeKind
  /** Serviço da AWS que a caixa representa; mantém o ícone mesmo com outro nome */
  service?: string
  /** Posição escolhida pela pessoa; sem ela, o desenho é organizado sozinho */
  position?: { x: number; y: number }
}

export interface GraphEdge {
  from: string
  to: string
  label?: string
}

export interface ArchitectureGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}
