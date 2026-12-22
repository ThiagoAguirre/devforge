import type { DiagramNode, Drawing } from '../../../../../shared/diagram'
import type { TextFile } from '../../../../../shared/files'
import { serviceOf } from '../services'

export interface Generated {
  files: TextFile[]
  /** O que ficou de fora ou precisa de atenção */
  notes: string[]
}

export interface Part {
  node: DiagramNode
  /** Código do serviço da AWS, também quando só o nome da peça diz qual é */
  service: string | undefined
  /** Nome único, sem acento nem espaço */
  name: string
}

/** "Fila de pedidos" vira fila-de-pedidos, ou fila_de_pedidos no Terraform. */
function plainName(label: string, separator: string): string {
  const name = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, separator)
    .replace(new RegExp(`^${separator}+|${separator}+$`, 'g'), '')
    .slice(0, 40)
  // Começar por número não é aceito nos dois formatos
  return /^[a-z]/.test(name) ? name : `parte${separator}${name}`.replace(/[-_]$/, '')
}

/** Peças que viram código; grupos, atores e casos de uso ficam de fora. */
export function partsOf(drawing: Drawing, separator: '-' | '_'): Part[] {
  const used = new Set<string>()
  return drawing.nodes
    .filter((node) => !['group', 'actor', 'usecase'].includes(node.kind))
    .map((node) => {
      const base = plainName(node.label, separator)
      let name = base
      for (let i = 2; used.has(name); i++) name = `${base}${separator}${i}`
      used.add(name)
      return { node, name, service: serviceOf(node)?.id }
    })
}

export const listNames = (parts: Part[]): string =>
  parts.map((part) => `"${part.node.label}"`).join(', ')

export const envName = (name: string): string => name.replaceAll('-', '_').toUpperCase()
