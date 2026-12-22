import { Icon } from '../../components/Icon'
import type { NodeKind } from '@shared/architecture'
import { icons } from './capacity'
import { serviceOf } from './services'

// Pictogramas próprios. Os nomes dos serviços continuam visíveis no diagrama.
const shapes: Record<string, string> = {
  lambda: 'M4 3h6l8 17h4M3 20l6-12M12 13l-3 7H3',
  s3: 'M4 6q8-5 16 0l-2 13q-6 4-12 0zM4 6q8 5 16 0M8 12q4 3 8 0',
  sqs: 'M2 5h20v14H2zM5 10h2v4H5zM11 10h2v4h-2zM17 10h2v4h-2z',
  alb: 'M12 2v6M4 16v-5h16v5M12 11v5M2 17h4v4H2zM10 17h4v4h-4zM18 17h4v4h-4z',
  fargate: 'M3 6l9-4 9 4v12l-9 4-9-4zM3 6l9 5 9-5M12 11v11M8 4l9 5',
  ec2: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  'api-gateway': 'M6 3H3v18h3M18 3h3v18h-3M6 12h12m-5-5 5 5-5 5',
  cloudfront: 'M12 2a10 10 0 1 0 .01 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  dynamodb: 'M4 5q8-6 16 0v14q-8 6-16 0zM4 5q8 6 16 0M4 12q8 5 16 0',
  sns: 'M3 10v5h5l12 5V4L8 10zM8 10v5l2 6'
}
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
  const shape = shapes[serviceOf({ label, service })?.id ?? '']
  return shape ? (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={shape} />
    </svg>
  ) : (
    <Icon name={icons[kind]} size={size} />
  )
}
