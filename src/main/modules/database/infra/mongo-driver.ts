import { BSON, MongoClient, type Document } from 'mongodb'
import { ROW_LIMIT, type SchemaTable } from '../../../../shared/database'
import {
  CONNECT_TIMEOUT_MS,
  QUERY_TIMEOUT_MS,
  tlsOptions,
  toCell,
  type Credentials,
  type DatabaseDriver
} from '../domain/driver'
import { mongoAddress } from '../domain/mongo-address'
import { parseMongoQuery } from '../domain/mongo-query'

const SAMPLE_SIZE = 20

async function withClient<T>(c: Credentials, action: (m: MongoClient) => Promise<T>): Promise<T> {
  const tls = tlsOptions(c.ssl)
  const { url, direct } = mongoAddress(c)
  const client = new MongoClient(url, {
    auth: c.user ? { username: c.user, password: c.password } : undefined,
    authSource: c.user ? c.mongo?.authSource || 'admin' : undefined,
    tls: tls !== null,
    tlsAllowInvalidCertificates: tls ? !tls.rejectUnauthorized : undefined,
    serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS,
    ...(c.mongo?.replicaSet && !c.mongo.srv && { replicaSet: c.mongo.replicaSet }),
    ...(direct && { directConnection: true }),
    appName: 'DevForge'
  })
  try {
    await client.connect()
    return await action(client)
  } finally {
    await client.close()
  }
}

const typeName = (value: unknown): string => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  if (typeof value !== 'object') return typeof value
  return (value as { _bsontype?: string })._bsontype ?? (value instanceof Date ? 'date' : 'object')
}

const cell = (value: unknown): string | null =>
  toCell(
    value !== null && typeof value === 'object' ? BSON.EJSON.stringify(value as Document) : value
  )

export const mongoDriver: DatabaseDriver = {
  version: (c) =>
    withClient(c, async (client) => {
      const info = await client.db(c.database).command({ buildInfo: 1 })
      return `MongoDB ${info.version}`
    }),

  schema: (c) =>
    withClient(c, async (client) => {
      const db = client.db(c.database)
      const collections = await db.listCollections({}, { nameOnly: true }).toArray()
      const names = collections.map((item) => item.name).filter((n) => !n.startsWith('system.'))
      return Promise.all(
        names.sort().map(async (name): Promise<SchemaTable> => {
          // Coleções não têm esquema fixo: os campos vêm de uma amostra
          const sample = await db.collection(name).find().limit(SAMPLE_SIZE).toArray()
          const fields = new Map<string, string>()
          for (const document of sample) {
            for (const [key, value] of Object.entries(document)) {
              if (!fields.has(key)) fields.set(key, typeName(value))
            }
          }
          return {
            schema: c.database,
            name,
            type: 'collection',
            columns: [...fields].map(([field, type]) => ({
              name: field,
              type,
              primaryKey: field === '_id'
            })),
            foreignKeys: []
          }
        })
      )
    }),

  run: (c, text, signal) => {
    const query = parseMongoQuery(text)
    return withClient(c, async (client) => {
      const collection = client.db(c.database).collection(query.collection)
      const options = { maxTimeMS: QUERY_TIMEOUT_MS, signal }
      const cursor = query.pipeline
        ? collection.aggregate([...query.pipeline, { $limit: ROW_LIMIT + 1 }], options)
        : collection
            .find(query.filter, { ...options, projection: query.projection, sort: query.sort })
            .limit(ROW_LIMIT + 1)
      const documents = await cursor.toArray()
      const columns = [...new Set(documents.flatMap((document) => Object.keys(document)))]
      return {
        columns,
        rows: documents.slice(0, ROW_LIMIT).map((d) => columns.map((name) => cell(d[name]))),
        truncated: documents.length > ROW_LIMIT,
        affected: null
      }
    })
  }
}
