import { CONNECTION_KINDS, type Connection } from '@shared/connections'
import type { IconName } from '../components/Icon'

export const kindLabelOf = (connection: Connection): string =>
  CONNECTION_KINDS.find((item) => item.id === connection.kind)!.label

export function iconOf({ kind }: Connection): IconName {
  if (kind === 'kafka') return 'kafka'
  return kind === 'aws' ? 'cloud' : 'database'
}

/** Onde a conexão aponta, em uma linha. */
export function describe(connection: Connection): string {
  switch (connection.kind) {
    case 'kafka':
      return connection.brokers
    case 'aws':
      return [connection.profile || 'perfil padrão', connection.region].join(' · ')
    default: {
      const { host, port, database, readOnly } = connection
      return `${host}:${port}${database && `/${database}`}${readOnly ? ' · somente leitura' : ''}`
    }
  }
}
