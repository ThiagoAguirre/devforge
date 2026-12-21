import { BSON, type Document } from 'mongodb'
import { UserError } from '../../../core/errors'

export interface MongoQuery {
  collection: string
  filter: Document
  projection?: Document
  sort?: Document
  pipeline?: Document[]
}

const EXAMPLE = '{ "collection": "pedidos", "filter": { "status": "pago" } }'

/** Lê o JSON do editor. Só leitura: estágios que gravam são recusados. */
export function parseMongoQuery(text: string): MongoQuery {
  let query: MongoQuery
  try {
    query = BSON.EJSON.parse(text) as MongoQuery
  } catch (error) {
    throw new UserError(`JSON inválido: ${(error as Error).message}. Exemplo: ${EXAMPLE}`)
  }
  if (!query || typeof query.collection !== 'string') {
    throw new UserError(`Informe a coleção. Exemplo: ${EXAMPLE}`)
  }
  if (query.pipeline !== undefined && !Array.isArray(query.pipeline)) {
    throw new UserError('"pipeline" precisa ser uma lista de estágios.')
  }
  if (query.pipeline?.some((stage) => '$out' in stage || '$merge' in stage)) {
    throw new UserError('O editor só lê dados: $out e $merge não são aceitos.')
  }
  return { ...query, filter: query.filter ?? {} }
}
