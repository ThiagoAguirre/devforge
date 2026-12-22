import type { Diagram } from '@shared/diagram'
import type { Plan, Profile } from './capacity'
import { fromGraph } from './model/arrange'
import { newId } from './model/edit'
import { callKey, type Assumptions } from './model/simulation'

/** Premissas do simulador. Os desenhos ficam com os diagramas. */
export interface SimulatorState {
  /** Diagramas comparados; o segundo é opcional */
  slots: [string | null, string | null]
  perMinute: number
  hours: number
  /** Por diagrama */
  assumptions: Record<string, Assumptions>
}

const oldKey = (projectId: string | null): string => 'devforge.aws.v1.' + (projectId ?? 'local')
const key = (projectId: string | null): string => 'devforge.aws.v2.' + (projectId ?? 'local')

const EMPTY: SimulatorState = { slots: [null, null], perMinute: 12, hours: 160, assumptions: {} }

export function loadSimulator(projectId: string | null): SimulatorState {
  try {
    const saved = JSON.parse(localStorage.getItem(key(projectId)) ?? 'null') as SimulatorState
    if (saved?.slots.length === 2 && typeof saved.assumptions === 'object') return saved
  } catch {
    // Sem armazenamento local ou com dados estragados, começa do zero
  }
  return EMPTY
}

/** false quando não deu para guardar. */
export function saveSimulator(projectId: string | null, state: SimulatorState): boolean {
  try {
    localStorage.setItem(key(projectId), JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function forgetSimulator(projectId: string): void {
  try {
    localStorage.removeItem(oldKey(projectId))
    localStorage.removeItem(key(projectId))
  } catch {
    // Sem armazenamento local, não há o que apagar
  }
}

interface OldState {
  plans: Plan[]
  perMinute: number
  hours: number
}

/** As duas arquiteturas do simulador antigo viram diagramas, com as premissas de cada uma. */
export function convertOld(state: OldState): { diagrams: Diagram[]; simulator: SimulatorState } {
  const assumptions: Record<string, Assumptions> = {}
  const diagrams = state.plans.map((plan): Diagram => {
    const id = newId()
    const { nodes, edges } = plan.graph
    const profiles: Record<string, Profile> = {}
    nodes.forEach((node, i) => (profiles[node.id] = plan.profiles[i]))
    const calls: Record<string, number> = {}
    edges.forEach((edge, i) => (calls[callKey(edge.from, edge.to)] = plan.calls[i]))
    assumptions[id] = { entry: plan.entry, profiles, calls }
    return {
      id,
      name: plan.name.trim().slice(0, 80) || 'Arquitetura AWS',
      type: 'aws',
      updatedAt: new Date().toISOString(),
      ...fromGraph(plan.graph)
    }
  })
  const [a = null, b = null] = diagrams.map((item) => item.id)
  const { perMinute, hours } = state
  return { diagrams, simulator: { slots: [a, b], perMinute, hours, assumptions } }
}

const migrating = new Map<string | null, Promise<void>>()

/** Uma vez por projeto, traz o que estava no simulador antigo. O original não é apagado. */
export function migrateSimulator(projectId: string | null): Promise<void> {
  if (!migrating.has(projectId)) migrating.set(projectId, migrate(projectId))
  return migrating.get(projectId)!
}

async function migrate(projectId: string | null): Promise<void> {
  try {
    if (localStorage.getItem(key(projectId))) return
    const old = JSON.parse(localStorage.getItem(oldKey(projectId)) ?? 'null') as OldState | null
    if (!old?.plans?.length) return
    const { diagrams, simulator } = convertOld(old)
    // O último salvo aparece primeiro na lista
    for (const diagram of [...diagrams].reverse()) {
      const result = await window.devforge.architecture.saveDiagram(projectId, diagram)
      if (!result.ok) return
    }
    saveSimulator(projectId, simulator)
  } catch {
    // Dados antigos ilegíveis: fica só o que já está nos diagramas
  }
}
