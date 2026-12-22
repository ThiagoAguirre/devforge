import type { GroupKind } from '../../../../../shared/diagram'

interface GroupStyle {
  label: string
  /** Cor da moldura. As da AWS são as do pacote oficial e valem nos dois temas. */
  color?: string
  dashed?: boolean
  /** Tem ícone oficial em assets/aws-groups */
  icon?: true
}

export const GROUPS: Record<GroupKind, GroupStyle> = {
  generic: { label: 'Grupo', dashed: true },
  layer: { label: 'Módulo ou camada' },
  system: { label: 'Limite do sistema' },
  cloud: { label: 'AWS Cloud', color: '#8c96a8', icon: true },
  account: { label: 'Conta AWS', color: '#e7157b', icon: true },
  region: { label: 'Região', color: '#00a4a6', dashed: true, icon: true },
  zone: { label: 'Zona de disponibilidade', color: '#00a4a6', dashed: true },
  vpc: { label: 'VPC', color: '#8c4fff', icon: true },
  'public-subnet': { label: 'Sub-rede pública', color: '#7aa116', icon: true },
  'private-subnet': { label: 'Sub-rede privada', color: '#00a4a6', icon: true },
  'security-group': { label: 'Grupo de segurança', color: '#dd344c' },
  'auto-scaling': { label: 'Auto Scaling', color: '#ed7100', dashed: true, icon: true },
  'data-center': { label: 'Data center próprio', color: '#7d8998', icon: true }
}

export const AWS_GROUPS: GroupKind[] = [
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
]
export const BASIC_GROUPS: GroupKind[] = ['system', 'layer', 'generic']
