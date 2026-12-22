import { randomUUID } from 'node:crypto'
import type { ArchitectureGraph } from '../../../../shared/architecture'
import type { Diagram } from '../../../../shared/diagram'
import { UserError } from '../../../core/errors'
import type { SettingsStore } from '../../settings/infra/settings-store'

const MAX_DIAGRAMS = 200

/** Diagramas de um projeto ou da tela inicial, do mais novo para o mais antigo. */
export class DiagramStore {
  constructor(private readonly settings: SettingsStore) {}

  list(scope: string): Diagram[] {
    const saved = this.settings.get<Diagram[]>(scope, 'diagrams')
    if (saved) return saved
    const old = this.settings.get<ArchitectureGraph>(scope, 'draft')
    if (!old?.nodes.length) return []
    // Primeira vez depois da atualização: o rascunho único vira um diagrama
    const diagrams = [fromDraft(old)]
    this.settings.set(scope, 'diagrams', diagrams)
    return diagrams
  }

  save(scope: string, diagram: Diagram): void {
    const others = this.list(scope).filter((item) => item.id !== diagram.id)
    this.replaceAll(scope, [diagram, ...others])
  }

  replaceAll(scope: string, diagrams: Diagram[]): void {
    if (diagrams.length > MAX_DIAGRAMS) {
      throw new UserError(`Cada projeto guarda até ${MAX_DIAGRAMS} diagramas.`)
    }
    this.settings.set(scope, 'diagrams', diagrams)
  }

  remove(scope: string, id: string): void {
    const rest = this.list(scope).filter((item) => item.id !== id)
    this.settings.set(scope, 'diagrams', rest)
  }
}

function fromDraft({ nodes, edges }: ArchitectureGraph): Diagram {
  return {
    id: randomUUID(),
    name: 'Rascunho',
    type: nodes.some((node) => node.service) ? 'aws' : 'software',
    updatedAt: new Date().toISOString(),
    nodes: nodes.map(({ position, ...node }, i) => ({
      ...node,
      // Sem posição só em rascunhos muito antigos, que nunca foram movidos
      x: position?.x ?? (i % 5) * 210,
      y: position?.y ?? Math.floor(i / 5) * 130
    })),
    edges: edges.map((edge, i) => ({ id: `l${i}`, ...edge }))
  }
}
