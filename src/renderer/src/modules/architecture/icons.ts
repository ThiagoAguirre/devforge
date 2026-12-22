import { iconPath, type IconName } from '../../components/icon-paths'
import type { DiagramNode, ElementKind, GroupKind } from '@shared/diagram'
import { serviceOf } from './services'

// Ícones oficiais da AWS, sem nenhuma alteração. Veja scripts/import-aws-icons.mjs
const services = import.meta.glob<string>('../../assets/aws/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
})
const groups = import.meta.glob<string>('../../assets/aws-groups/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default'
})

/** Um endereço só por ícone, que também funciona dentro de um SVG exportado. */
const addresses = new Map<string, string>()
function address(files: Record<string, string>, path: string): string | undefined {
  if (!files[path]) return undefined
  if (!addresses.has(path)) {
    addresses.set(path, 'data:image/svg+xml,' + encodeURIComponent(files[path]))
  }
  return addresses.get(path)
}

export const serviceIcon = (node: Pick<DiagramNode, 'label' | 'service'>): string | undefined =>
  address(services, `../../assets/aws/${serviceOf(node)?.id}.svg`)

export const groupIcon = (kind: GroupKind): string | undefined =>
  address(groups, `../../assets/aws-groups/${kind}.svg`)

export const KIND_ICON: Record<ElementKind, IconName> = {
  client: 'user',
  external: 'cloud',
  service: 'network',
  module: 'overview',
  queue: 'kafka',
  database: 'database',
  cache: 'redis',
  actor: 'user',
  usecase: 'check',
  group: 'group'
}

export const kindPath = (kind: ElementKind): string => iconPath(KIND_ICON[kind])
