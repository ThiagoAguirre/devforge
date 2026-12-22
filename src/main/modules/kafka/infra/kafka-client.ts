import { Admin, Consumer, Producer, stringSerializers, type BaseOptions } from '@platformatic/kafka'
import type {
  KafkaMessage,
  KafkaOverview,
  KafkaServer,
  NewKafkaMessage,
  NewKafkaTopic
} from '../../../../shared/kafka'
import { UserError } from '../../../core/errors'

const MESSAGE_LIMIT = 50
const READ_TIMEOUT_MS = 6000
const MAX_VALUE = 5000
/** Bit que marca registros internos do Kafka, como o fim de uma transação */
const CONTROL_BATCH = 0b100000

export type KafkaAccess = KafkaServer & { password: string }

const options = ({ brokers, login, user, password, ssl }: KafkaAccess): BaseOptions => ({
  clientId: 'devforge',
  bootstrapBrokers: brokers.split(',').map((item) => item.trim()),
  connectTimeout: 5000,
  timeout: 8000,
  retries: 1,
  // tlsServerName: sem o nome do servidor, serviços na nuvem não sabem qual certificado mandar
  ...(ssl !== 'off' && { tls: { rejectUnauthorized: ssl === 'verify' }, tlsServerName: true }),
  ...(login !== 'none' && { sasl: { mechanism: login, username: user, password } })
})

/** O cliente agrupa os erros; o motivo real costuma estar no mais interno. */
function explain(error: unknown): UserError {
  if (error instanceof UserError) return error
  const messages: string[] = []
  const visit = (item: unknown): void => {
    if (!(item instanceof Error)) return
    messages.push(`${(item as NodeJS.ErrnoException).code ?? ''} ${item.message}`)
    if (item instanceof AggregateError) item.errors.forEach(visit)
    visit(item.cause)
  }
  visit(error)
  const all = messages.join('\n')
  if (/PLT_KFK_AUTHENTICATION|SASL|authentication failed/i.test(all)) {
    return new UserError('O Kafka recusou o acesso. Confira o usuário, a senha e o tipo de login.')
  }
  if (/certificate|self.signed|altnames/i.test(all)) {
    return new UserError(
      'O certificado do Kafka não é reconhecido. Em desenvolvimento, use TLS sem verificar o certificado.'
    )
  }
  if (/wrong version number|EPROTO/i.test(all)) {
    return new UserError('Este broker não usa TLS nessa porta. Desligue o TLS ou troque a porta.')
  }
  if (/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|connection to .* (failed|timed out)/i.test(all)) {
    return new UserError('Não consegui falar com o Kafka. Confira o endereço, a porta e o TLS.')
  }
  if (/connection closed/i.test(all)) {
    return new UserError('O Kafka fechou a conexão. Ele pode exigir senha ou TLS nessa porta.')
  }
  if (/already exists/i.test(all)) return new UserError('Já existe um tópico com esse nome.')
  return new UserError(`O Kafka devolveu um erro: ${messages.at(-1)?.trim() ?? 'sem descrição'}`)
}

async function using<C extends { close(): Promise<void> }, T>(
  client: C,
  action: (client: C) => Promise<T>
): Promise<T> {
  try {
    return await action(client)
  } catch (error) {
    throw explain(error)
  } finally {
    await client.close().catch(() => {})
  }
}

const reader = (access: KafkaAccess): Consumer =>
  // O cliente exige um nome de grupo, mas nada aqui entra em um grupo de verdade
  new Consumer({ ...options(access), groupId: 'devforge', autocommit: false })

const sum = (values: bigint[]): bigint => values.reduce((total, value) => total + value, 0n)

async function readOffsets(
  access: KafkaAccess,
  topics: string[]
): Promise<{ first: Map<string, bigint[]>; end: Map<string, bigint[]> }> {
  if (topics.length === 0) return { first: new Map(), end: new Map() }
  return using(reader(access), async (consumer) => ({
    first: await consumer.listOffsets({ topics, timestamp: -2n }),
    end: await consumer.listOffsets({ topics, timestamp: -1n })
  }))
}

export async function readOverview(access: KafkaAccess): Promise<KafkaOverview> {
  return using(new Admin(options(access)), async (admin) => {
    const names = (await admin.listTopics({ includeInternals: false })).sort()
    const { first, end } = await readOffsets(access, names)
    const metadata = await admin.metadata({ topics: names })

    // Alguns servidores restringem os grupos; os tópicos continuam úteis sem eles
    const groups = await admin.listGroups().catch(() => new Map())
    const ids = [...groups.keys()]
    const committed =
      ids.length > 0 ? await admin.listConsumerGroupOffsets({ groups: ids }).catch(() => []) : []
    const lagOf = (id: string): string => {
      const group = committed.find((item) => item.groupId === id)
      if (!group) return '?'
      const lags = group.topics.flatMap((topic) =>
        topic.partitions
          .filter((p) => p.committedOffset >= 0n)
          .map((p) => (end.get(topic.name)?.[p.partitionIndex] ?? 0n) - p.committedOffset)
      )
      return sum(lags.filter((lag) => lag > 0n)).toString()
    }

    return {
      brokers: [...metadata.brokers.values()].map((broker) => `${broker.host}:${broker.port}`),
      topics: names.map((name) => ({
        name,
        partitions: end.get(name)?.length ?? 0,
        messages: (sum(end.get(name) ?? []) - sum(first.get(name) ?? [])).toString()
      })),
      groups: ids.map((id) => ({
        id,
        state: String(groups.get(id)!.state).toLowerCase(),
        lag: lagOf(id)
      }))
    }
  })
}

export async function createTopic(access: KafkaAccess, topic: NewKafkaTopic): Promise<void> {
  await using(new Admin(options(access)), (admin) =>
    admin.createTopics({ topics: [topic.name], partitions: topic.partitions, replicas: 1 })
  )
}

export async function produce(access: KafkaAccess, message: NewKafkaMessage): Promise<void> {
  const producer = new Producer({ ...options(access), serializers: stringSerializers })
  await using(producer, (client) =>
    client.send({
      messages: [
        // Sem chave, o cliente distribui as mensagens entre as partições
        { topic: message.topic, value: message.value, ...(message.key && { key: message.key }) }
      ]
    })
  )
}

const text = (value: Buffer | null | undefined): string | null =>
  value ? value.toString('utf8').slice(0, MAX_VALUE) : null

/**
 * Lê uma partição de `offset` até `end` direto do broker líder. Não entra em grupo
 * nenhum, então não provoca rebalanceamento nem move a posição de quem já consome.
 */
async function readPartition(
  consumer: Consumer,
  source: { topicId: string; partition: number; leader: number; offset: bigint; end: bigint }
): Promise<KafkaMessage[]> {
  const messages: KafkaMessage[] = []
  const deadline = Date.now() + READ_TIMEOUT_MS
  let next = source.offset
  while (next < source.end && Date.now() < deadline) {
    const response = await consumer.fetch({
      node: source.leader,
      maxWaitTime: 500,
      topics: [
        {
          topicId: source.topicId,
          partitions: [
            {
              partition: source.partition,
              currentLeaderEpoch: -1,
              fetchOffset: next,
              lastFetchedEpoch: -1,
              partitionMaxBytes: 1024 * 1024
            }
          ]
        }
      ]
    })
    const batches = response.responses[0]?.partitions[0]?.records ?? []
    if (batches.length === 0) break
    for (const batch of batches) {
      next = batch.firstOffset + BigInt(batch.lastOffsetDelta) + 1n
      if (batch.attributes & CONTROL_BATCH) continue
      for (const record of batch.records) {
        const offset = batch.firstOffset + BigInt(record.offsetDelta)
        // O broker devolve o lote inteiro, que pode começar antes do pedido
        if (offset < source.offset) continue
        messages.push({
          partition: source.partition,
          offset: offset.toString(),
          key: text(record.key),
          value: text(record.value),
          timestamp: new Date(Number(batch.firstTimestamp + record.timestampDelta)).toISOString()
        })
      }
    }
  }
  return messages
}

export async function lastMessages(access: KafkaAccess, topic: string): Promise<KafkaMessage[]> {
  const { first, end } = await readOffsets(access, [topic])
  return using(reader(access), async (consumer) => {
    const metadata = (await consumer.metadata({ topics: [topic] })).topics.get(topic)
    if (!metadata) throw new UserError('Esse tópico não existe mais.')
    const messages: KafkaMessage[] = []
    // Uma partição por vez: a conexão de leitura é a mesma
    for (const [partition, last] of (end.get(topic) ?? []).entries()) {
      const oldest = first.get(topic)?.[partition] ?? 0n
      const wanted = last - BigInt(MESSAGE_LIMIT)
      messages.push(
        ...(await readPartition(consumer, {
          topicId: metadata.id,
          partition,
          leader: metadata.partitions[partition].leader,
          offset: wanted > oldest ? wanted : oldest,
          end: last
        }))
      )
    }
    return messages
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || Number(b.offset) - Number(a.offset))
      .slice(0, MESSAGE_LIMIT)
  })
}
