import type { DatabaseFields } from '../../../../shared/database'

/** Endereço sem usuário nem senha, que vão à parte. Aceita vários servidores com vírgula. */
export function mongoAddress({ host, port, mongo }: DatabaseFields): {
  url: string
  /** Fala só com o servidor informado, sem procurar os outros do replica set */
  direct: boolean
} {
  if (mongo?.srv) return { url: `mongodb+srv://${host}/`, direct: false }
  const hosts = host.split(',')
  if (hosts.length === 1) {
    return { url: `mongodb://${host}:${port}/`, direct: !mongo?.replicaSet }
  }
  const list = hosts.map((item) => (/:\d+$/.test(item) ? item : `${item}:${port}`))
  return { url: `mongodb://${list.join(',')}/`, direct: false }
}
