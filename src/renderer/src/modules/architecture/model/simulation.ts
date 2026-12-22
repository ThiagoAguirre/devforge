import type { Diagram } from '../../../../../shared/diagram'
import { toArchitecture } from '../../../../../shared/diagram'
import { plan, type Plan, type Profile } from '../capacity'

/** O que a pessoa informou sobre um diagrama. O que faltar usa os valores de exemplo. */
export interface Assumptions {
  entry?: string
  /** Por peça */
  profiles: Record<string, Profile>
  /** Chamadas por requisição, por ligação ("origem>destino") */
  calls: Record<string, number>
}

export const callKey = (from: string, to: string): string => `${from}>${to}`

/** Junta o desenho atual com as premissas; peças novas entram com valores de exemplo. */
export function planOf(diagram: Diagram, assumptions?: Assumptions): Plan {
  const graph = toArchitecture(diagram)
  const base = plan(diagram.name, graph)
  const entry = assumptions?.entry
  return {
    ...base,
    entry: graph.nodes.some((node) => node.id === entry) ? entry! : base.entry,
    profiles: graph.nodes.map((node, i) => assumptions?.profiles[node.id] ?? base.profiles[i]),
    calls: graph.edges.map(
      (edge, i) => assumptions?.calls[callKey(edge.from, edge.to)] ?? base.calls[i]
    )
  }
}
