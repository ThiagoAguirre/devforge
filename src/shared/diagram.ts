import type { ArchitectureGraph, NodeKind } from './architecture'

export type DiagramType = 'aws' | 'software' | 'usecase'

/** O que uma peça do desenho é. Grupos contêm outras peças, inclusive outros grupos. */
export type ElementKind = NodeKind | 'actor' | 'usecase' | 'group'

export const GROUP_KINDS = [
  'generic',
  'layer',
  'system',
  'cloud',
  'account',
  'region',
  'zone',
  'vpc',
  'public-subnet',
  'private-subnet',
  'security-group',
  'auto-scaling',
  'data-center'
] as const
export type GroupKind = (typeof GROUP_KINDS)[number]

export type Side = 'top' | 'right' | 'bottom' | 'left'

/** Ligações de caso de uso. Sem relação, é uma seta comum. */
export type Relation = 'association' | 'include' | 'extend' | 'generalization'

export interface UseCaseDetails {
  goal?: string
  before?: string
  main?: string
  alternatives?: string
  rules?: string
}

export interface DiagramNode {
  id: string
  label: string
  kind: ElementKind
  /** Serviço da AWS; mantém o ícone mesmo com outro nome */
  service?: string
  /** Só em grupos */
  group?: GroupKind
  /** Grupo em que a peça está */
  parent?: string
  /** Posição no desenho inteiro, e não dentro do grupo */
  x: number
  y: number
  /** Só em grupos; as outras peças têm tamanho próprio */
  width?: number
  height?: number
  details?: UseCaseDetails
  /** Peças de outros diagramas que atendem este caso de uso */
  servedBy?: { diagram: string; node: string }[]
}

export interface DiagramEdge {
  id: string
  from: string
  to: string
  label?: string
  dashed?: boolean
  relation?: Relation
  /** Sem lado escolhido, a seta sai pelo lado mais próximo */
  fromSide?: Side
  toSide?: Side
}

export interface Drawing {
  nodes: DiagramNode[]
  edges: DiagramEdge[]
}

export interface Diagram extends Drawing {
  id: string
  name: string
  type: DiagramType
  updatedAt: string
}

const isPart = (kind: ElementKind): kind is NodeKind =>
  kind !== 'group' && kind !== 'actor' && kind !== 'usecase'

/** Só as peças que recebem e fazem chamadas, para o simulador de carga. */
export function toArchitecture({ nodes, edges }: Drawing): ArchitectureGraph {
  const parts = nodes.flatMap(({ id, label, kind, service }) =>
    isPart(kind) ? [{ id, label, kind, service }] : []
  )
  const ids = new Set(parts.map((node) => node.id))
  return {
    nodes: parts,
    edges: edges
      .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
      .map(({ from, to, label }) => ({ from, to, label }))
  }
}
