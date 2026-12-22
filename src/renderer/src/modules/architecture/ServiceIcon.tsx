import { Icon } from '../../components/Icon'
import type { NodeKind } from '@shared/architecture'
import { icons } from './capacity'
import { serviceOf } from './services'

// Ícones oficiais da AWS, sem nenhuma alteração. Veja scripts/import-aws-icons.mjs
const files = import.meta.glob<string>('../../assets/aws/*.svg', {
  eager: true,
  query: '?url',
  import: 'default'
})

export function ServiceIcon({
  kind,
  label,
  service,
  size = 18
}: {
  kind: NodeKind
  label: string
  service?: string
  size?: number
}): React.JSX.Element {
  const file = files[`../../assets/aws/${serviceOf({ label, service })?.id}.svg`]
  return file ? (
    <img className="aws-icon" src={file} alt="" width={size} height={size} draggable={false} />
  ) : (
    <Icon name={icons[kind]} size={size} />
  )
}
