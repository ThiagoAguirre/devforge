import type { DiagramEdge, Drawing, Relation } from '../../../../../shared/diagram'

export interface Issue {
  /** Peça ou ligação com o problema */
  id: string
  text: string
}

export const RELATIONS: { id: Relation; label: string; help: string }[] = [
  { id: 'association', label: 'Associação', help: 'O ator participa do caso.' },
  { id: 'include', label: 'Inclui (include)', help: 'O caso sempre usa o outro.' },
  { id: 'extend', label: 'Estende (extend)', help: 'O caso acrescenta algo ao outro, às vezes.' },
  { id: 'generalization', label: 'Generalização', help: 'É um tipo mais específico do outro.' }
]

/** Relação mais provável ao ligar duas peças de um diagrama de caso de uso. */
export function relationFor(drawing: Drawing, from: string, to: string): Relation | undefined {
  const kind = (id: string): string | undefined => drawing.nodes.find((n) => n.id === id)?.kind
  const [a, b] = [kind(from), kind(to)]
  if (a === 'actor' && b === 'actor') return 'generalization'
  if (a === 'usecase' && b === 'usecase') return 'include'
  if ((a === 'actor' && b === 'usecase') || (a === 'usecase' && b === 'actor')) return 'association'
  return undefined
}

function problemOf(drawing: Drawing, edge: DiagramEdge): string | null {
  const from = drawing.nodes.find((node) => node.id === edge.from)
  const to = drawing.nodes.find((node) => node.id === edge.to)
  if (!from || !to) return null
  const names = `“${from.label}” e “${to.label}”`
  const kinds = [from.kind, to.kind]
  if (kinds.some((kind) => kind !== 'actor' && kind !== 'usecase')) {
    return `A ligação entre ${names} precisa ser entre atores e casos de uso.`
  }
  switch (edge.relation ?? 'association') {
    case 'association':
      return from.kind === to.kind ? `Associação liga um ator a um caso. Revise ${names}.` : null
    case 'generalization':
      return from.kind === to.kind
        ? null
        : `Generalização liga dois atores ou dois casos. Revise ${names}.`
    default:
      return kinds.every((kind) => kind === 'usecase')
        ? null
        : `Include e extend ligam dois casos de uso. Revise ${names}.`
  }
}

/** Conferência do diagrama de caso de uso. */
export function checkUseCases(drawing: Drawing): Issue[] {
  const { nodes, edges } = drawing
  const linked = new Set(edges.flatMap((edge) => [edge.from, edge.to]))
  const systems = new Set(nodes.filter((n) => n.group === 'system').map((n) => n.id))
  const parentOf = new Map(nodes.map((node) => [node.id, node.parent]))
  const inSystem = (id: string): boolean => {
    let parent = parentOf.get(id)
    while (parent !== undefined && !systems.has(parent)) parent = parentOf.get(parent)
    return parent !== undefined
  }
  const issues: Issue[] = []
  for (const node of nodes) {
    const name = `“${node.label}”`
    if (node.kind === 'actor') {
      if (!linked.has(node.id)) issues.push({ id: node.id, text: `O ator ${name} está solto.` })
      if (inSystem(node.id)) {
        issues.push({ id: node.id, text: `O ator ${name} deve ficar fora do sistema.` })
      }
    }
    if (node.kind === 'usecase') {
      if (!linked.has(node.id)) {
        issues.push({ id: node.id, text: `O caso ${name} não tem ligação.` })
      }
      if (systems.size > 0 && !inSystem(node.id)) {
        issues.push({ id: node.id, text: `O caso ${name} está fora do limite do sistema.` })
      }
    }
  }
  for (const edge of edges) {
    const text = problemOf(drawing, edge)
    if (text) issues.push({ id: edge.id, text })
  }
  return issues
}
