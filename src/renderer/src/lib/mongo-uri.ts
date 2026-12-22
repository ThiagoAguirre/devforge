import type { DatabaseFields, MongoOptions } from '../../../shared/database'

type MongoFields = Pick<DatabaseFields, 'host' | 'port' | 'user' | 'database' | 'ssl'> & {
  password: string
  mongo: MongoOptions
}

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** Lê o endereço que o Atlas mostra em "Connect". null se não for um endereço do MongoDB. */
export function parseMongoUri(text: string): MongoFields | null {
  const match =
    /^mongodb(\+srv)?:\/\/(?:([^:@/]*)(?::([^@/]*))?@)?([^/?]+)(?:\/([^?]*))?(?:\?(.*))?$/.exec(
      text.trim()
    )
  if (!match) return null
  const [, srv, user = '', password = '', address, database = '', query = ''] = match
  const options = new URLSearchParams(query)
  const tls = options.get('tls') ?? options.get('ssl') ?? (srv ? 'true' : 'false')
  const insecure = ['tlsInsecure', 'tlsAllowInvalidCertificates'].some(
    (name) => options.get(name) === 'true'
  )
  const single = srv || address.includes(',') ? null : /^(.*):(\d+)$/.exec(address)
  return {
    host: single ? single[1] : address,
    port: single ? Number(single[2]) : 27017,
    user: decode(user),
    // O Atlas mostra <db_password> no lugar da senha
    password: /^<.*>$/.test(decode(password)) ? '' : decode(password),
    database: decode(database),
    ssl: tls !== 'true' ? 'off' : insecure ? 'insecure' : 'verify',
    mongo: {
      srv: Boolean(srv),
      // Sem authSource, o MongoDB procura o usuário no banco do endereço
      authSource: options.get('authSource') ?? (srv ? '' : decode(database)),
      replicaSet: options.get('replicaSet') ?? ''
    }
  }
}
