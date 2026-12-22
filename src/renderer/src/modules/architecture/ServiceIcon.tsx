import type { ElementKind } from '@shared/diagram'
import { Icon } from '../../components/Icon'
import { KIND_ICON, serviceIcon } from './icons'

interface ServiceIconProps {
  kind: ElementKind
  label: string
  service?: string
  size?: number
}

/** Ícone oficial do serviço da AWS ou, nas outras peças, o ícone do tipo. */
export function ServiceIcon({
  kind,
  label,
  service,
  size = 18
}: ServiceIconProps): React.JSX.Element {
  const file = serviceIcon({ label, service })
  return file ? (
    <img className="aws-icon" src={file} alt="" width={size} height={size} draggable={false} />
  ) : (
    <Icon name={KIND_ICON[kind]} size={size} />
  )
}
