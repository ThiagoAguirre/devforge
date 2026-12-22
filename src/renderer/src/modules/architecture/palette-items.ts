import { NODE_KINDS } from '@shared/architecture'
import type { DiagramNode, DiagramType, GroupKind } from '@shared/diagram'
import { AWS_GROUPS, BASIC_GROUPS, GROUPS } from './model/groups'
import { SERVICE_GROUPS } from './services'

export interface PaletteItem {
  key: string
  label: string
  /** Outros nomes para a busca */
  words?: string[]
  make: Pick<DiagramNode, 'label' | 'kind' | 'service' | 'group'>
}
export interface PaletteSection {
  title: string
  items: PaletteItem[]
  /** Começa fechada; a busca procura nela do mesmo jeito */
  closed?: boolean
}

const group = (kind: GroupKind): PaletteItem => ({
  key: `grupo:${kind}`,
  label: GROUPS[kind].label,
  make: { label: GROUPS[kind].label, kind: 'group', group: kind }
})
const parts: PaletteSection = {
  title: 'Peças',
  items: NODE_KINDS.map(({ id, label }) => ({
    key: `peca:${id}`,
    label,
    make: { label, kind: id }
  }))
}
const basicGroups: PaletteSection = { title: 'Grupos', items: BASIC_GROUPS.map(group) }
const awsGroups: PaletteSection = { title: 'Grupos da AWS', items: AWS_GROUPS.map(group) }
const services: PaletteSection[] = SERVICE_GROUPS.map(({ title, services }) => ({
  title,
  items: services.map(({ id, kind, label, names }) => ({
    key: `aws:${id}`,
    label,
    words: names,
    make: { label, kind, service: id }
  }))
}))
const useCases: PaletteSection = {
  title: 'Casos de uso',
  items: [
    { key: 'ator', label: 'Ator', make: { label: 'Ator', kind: 'actor' } },
    { key: 'caso', label: 'Caso de uso', make: { label: 'Fazer algo', kind: 'usecase' } },
    group('system')
  ]
}
const closed = (section: PaletteSection): PaletteSection => ({ ...section, closed: true })

/** Cada tipo de diagrama começa pelo que mais usa, mas pode misturar as peças. */
export const PALETTES: Record<DiagramType, PaletteSection[]> = {
  aws: [...services, awsGroups, parts, basicGroups],
  software: [parts, basicGroups, ...[...services, awsGroups].map(closed)],
  usecase: [useCases, closed({ title: 'Grupos', items: BASIC_GROUPS.slice(1).map(group) })]
}

export const findItem = (key: string): PaletteItem | undefined =>
  Object.values(PALETTES)
    .flat()
    .flatMap((section) => section.items)
    .find((item) => item.key === key)

export const TYPES: { id: DiagramType; label: string; help: string }[] = [
  { id: 'aws', label: 'Arquitetura AWS', help: 'Serviços e redes com os ícones oficiais.' },
  { id: 'software', label: 'Arquitetura de software', help: 'Módulos, serviços, bancos e filas.' },
  { id: 'usecase', label: 'Casos de uso', help: 'Quem usa o sistema e para quê.' }
]
export const typeLabel = (type: DiagramType): string =>
  TYPES.find((item) => item.id === type)!.label
