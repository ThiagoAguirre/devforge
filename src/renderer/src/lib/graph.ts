import { NODE_KINDS } from '@shared/architecture'

export const kindLabel = (kind: string): string =>
  NODE_KINDS.find((item) => item.id === kind)?.label ?? kind
