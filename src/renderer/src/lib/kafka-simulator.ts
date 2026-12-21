export interface SimulatedMessage {
  id: number
  key: string
  partition: number
  offset: number
}

/** Mesma chave, mesma partição. O Kafka real usa murmur2; aqui basta um hash simples. */
export function partitionFor(key: string, sequence: number, partitions: number): number {
  if (key === '') return sequence % partitions
  let hash = 0
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return hash % partitions
}

/** Consumidor responsável por cada partição, em faixas contíguas como o "range" do Kafka. */
export function assign(partitions: number, consumers: number): number[] {
  const share = Math.floor(partitions / consumers)
  const extra = partitions % consumers
  const owners: number[] = []
  for (let consumer = 0; consumer < consumers; consumer++) {
    const count = share + (consumer < extra ? 1 : 0)
    for (let i = 0; i < count; i++) owners.push(consumer)
  }
  return owners
}
