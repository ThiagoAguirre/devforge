import type { ArchitectureGraph, GraphNode, NodeKind } from '../../../../shared/architecture'
import { SERVICES } from './services'

export const volumes = [10, 100, 1000, 10000]
// Hipóteses para explorar o modelo, sem relação com cotas de uma conta AWS.
const examples: Record<NodeKind, number> = {
  client: 1,
  external: 2000,
  service: 400,
  module: 400,
  cache: 1500,
  database: 200,
  queue: 1000
}
export interface Settings {
  entry: string
  perMinute: number
  /** Operações por segundo de cada serviço */
  capacity: number[]
  /** Chamadas por requisição em cada ligação */
  calls: number[]
}
export function defaults(graph: ArchitectureGraph): Settings {
  return {
    entry:
      graph.nodes.find((n) => n.kind === 'client')?.id ??
      graph.nodes.find((n) => !graph.edges.some((e) => e.to === n.id))?.id ??
      '',
    perMinute: 12,
    capacity: graph.nodes.map((n) => examples[n.kind]),
    calls: graph.edges.map<number>((e) => (e.label === 'falhas' ? 0 : 1))
  }
}

export interface Row {
  i: number
  demand: number
  ratio: number
}
interface Scenario<R> {
  users: number
  rate: number
  rows: R[]
  peak: R
}
interface Failure {
  error: string
  scenarios?: undefined
}
interface Success<S> {
  error?: undefined
  scenarios: S[]
  ignored: GraphNode[]
  /** Usuários ativos até o primeiro serviço saturar */
  limit: number
}
export function simulate(graph: ArchitectureGraph, s: Settings): Failure | Success<Scenario<Row>> {
  const { nodes, edges } = graph
  const index = new Map(nodes.map((n, i) => [n.id, i]))
  const start = index.get(s.entry)
  if (start === undefined || nodes.length < 2)
    return { error: 'Inclua uma entrada e pelo menos um serviço no desenho.' }
  if (index.size !== nodes.length || edges.some((e) => !index.has(e.from) || !index.has(e.to)))
    return { error: 'Confira os identificadores e as ligações do desenho.' }
  const positive = (v: number): boolean => Number.isFinite(v) && v > 0
  if (
    !positive(s.perMinute) ||
    s.capacity.length !== nodes.length ||
    s.calls.length !== edges.length ||
    s.capacity.some((v) => !positive(v)) ||
    s.calls.some((v) => !Number.isFinite(v) || v < 0)
  )
    return { error: 'Use valores positivos. Somente as chamadas por ligação podem ser zero.' }
  const outgoing = nodes.map(() => [] as { to: number; calls: number }[])
  edges.forEach((e, i) => {
    if (s.calls[i] > 0)
      outgoing[index.get(e.from)!].push({ to: index.get(e.to)!, calls: s.calls[i] })
  })
  // Só a parte alcançável recebe carga. Ordenação topológica soma ramos que convergem.
  const reachable = new Set([start])
  const pending = nodes.map(() => 0)
  for (const i of reachable)
    for (const { to } of outgoing[i]) {
      reachable.add(to)
      pending[to]++
    }
  const queue = [...reachable].filter((i) => !pending[i])
  const factors = nodes.map<number>(() => 0)
  factors[start] = 1
  for (const i of queue)
    for (const { to, calls } of outgoing[i]) {
      factors[to] += factors[i] * calls
      if (--pending[to] === 0) queue.push(to)
    }
  if (queue.length !== reachable.size)
    return {
      error:
        'Há um ciclo no caminho ativo. Zere a ligação de retorno e inclua as repetições na média de chamadas.'
    }
  const services = queue.filter((i) => nodes[i].kind !== 'client')
  if (!services.length)
    return { error: 'Conecte a entrada a um serviço e verifique o sentido das setas.' }
  const scenarios = volumes.map((users) => {
    const rate = (users * s.perMinute) / 60
    const rows = services
      .map((i) => {
        const demand = rate * factors[i]
        return { i, demand, ratio: demand / s.capacity[i] }
      })
      .sort((a, b) => b.ratio - a.ratio)
    return { users, rate, rows, peak: rows[0] }
  })
  if (scenarios.some((r) => !positive(r.rate) || r.rows.some((row) => !positive(row.ratio))))
    return { error: 'Os valores estão fora do intervalo calculável.' }
  return {
    scenarios,
    ignored: nodes.filter((_, i) => !reachable.has(i)),
    limit: scenarios[0].users / scenarios[0].peak.ratio
  }
}

// Recursos por operação e capacidade total do serviço.
export interface Profile {
  ops: number
  cores: number
  cpuMs: number
  ram: number
  base: number
  mb: number
  ms: number
  fixed: number
  million: number
}
export function profile(kind: NodeKind): Profile {
  const compute = kind === 'service' || kind === 'module' || kind === 'database'
  return {
    ops: examples[kind],
    cores: compute ? 2 : 0,
    cpuMs: compute ? 4 : 0,
    ram: compute ? 1024 : 0,
    base: compute ? 256 : 0,
    mb: compute ? 2 : 0,
    ms: kind === 'database' ? 8 : compute ? 20 : 3,
    fixed: compute ? 30 : 0,
    million: compute ? 0 : 1
  }
}

export interface Plan {
  name: string
  graph: ArchitectureGraph
  entry: string
  /** Na mesma ordem das ligações do desenho */
  calls: number[]
  /** Na mesma ordem das caixas do desenho */
  profiles: Profile[]
}
export function plan(name: string, graph: ArchitectureGraph): Plan {
  const s = defaults(graph)
  return {
    name,
    graph,
    entry: s.entry,
    calls: s.calls,
    profiles: graph.nodes.map((n) => profile(n.kind))
  }
}

export interface LoadRow extends Row {
  cpu: number
  memory: number
  reason: 'CPU' | 'RAM' | 'Operações'
  capacity: number
  cost: number
}
export interface LoadScenario extends Scenario<LoadRow> {
  cost: number
  /** null quando algum serviço satura */
  latency: number | null
}
export function evaluate(
  p: Plan,
  perMinute: number,
  hours: number
): Failure | Success<LoadScenario> {
  const { graph, entry, calls, profiles } = p
  if (!Number.isFinite(hours) || hours <= 0 || hours > 744)
    return { error: 'Defina entre 0 e 744 horas mensais de tráfego, acima de zero.' }
  if (
    profiles.length !== graph.nodes.length ||
    profiles.some(
      (v) =>
        Object.values(v).some((x) => !Number.isFinite(x) || x < 0) ||
        !v.ops ||
        !v.ms ||
        (v.cpuMs > 0 && !v.cores) ||
        (v.ram > 0 ? v.base >= v.ram : v.base + v.mb > 0)
    )
  )
    return {
      error:
        'Revise as capacidades. Tempo e operações devem ser positivos. A RAM deve exceder a base e o uso de CPU requer vCPU.'
    }
  const capacity = profiles.map((v) =>
    Math.min(
      v.ops,
      v.cpuMs ? (v.cores * 1000) / v.cpuMs : Infinity,
      v.mb ? ((v.ram - v.base) * 1000) / (v.ms * v.mb) : Infinity
    )
  )
  const simulation = simulate(graph, { entry, calls, perMinute, capacity })
  if (!simulation.scenarios) return { error: simulation.error }
  const fixed = profiles.reduce(
    (sum, v, i) => sum + (graph.nodes[i].kind === 'client' ? 0 : v.fixed),
    0
  )
  const scenarios = simulation.scenarios.map((s) => {
    let cost = fixed,
      latency = 0
    const rows = s.rows.map((row): LoadRow => {
      const { i, demand, ratio } = row,
        v = profiles[i]
      const cpu = v.cores ? (demand * v.cpuMs) / 1000 / v.cores : 0
      const memory = v.ram ? (v.base + ((demand * v.ms) / 1000) * v.mb) / v.ram : 0
      const reason =
        v.cpuMs && capacity[i] === (v.cores * 1000) / v.cpuMs
          ? 'CPU'
          : v.mb && capacity[i] < v.ops
            ? 'RAM'
            : 'Operações'
      const variable = (demand * hours * 3600 * v.million) / 1e6
      cost += variable
      // Soma serial de trabalho por requisição, incluindo consumidores de fila.
      if (ratio < 1) latency += ((demand / s.rate) * v.ms) / (1 - ratio)
      return { ...row, cpu, memory, reason, capacity: capacity[i], cost: variable + v.fixed }
    })
    return { ...s, rows, peak: rows[0], cost, latency: s.peak.ratio >= 1 ? null : latency }
  })
  if (scenarios.some((s) => !Number.isFinite(s.cost) || !Number.isFinite(s.latency ?? 0)))
    return { error: 'Reduza os valores para recalcular.' }
  return { ...simulation, scenarios }
}

export function parseDesign(raw: string): Plan {
  const fail = (): never => {
    throw new Error('A IA retornou um desenho inválido. Tente novamente ou escolha um modelo.')
  }
  const data = JSON.parse(
    raw
      .trim()
      .replace(/^\x60{3}(json)?\s*/i, '')
      .replace(/\x60{3}$/, '')
  ) as { services: string[]; links: number[][] }
  if (
    !Array.isArray(data?.services) ||
    !data.services.length ||
    data.services.length > 20 ||
    !Array.isArray(data.links) ||
    data.links.length > 60
  )
    fail()
  const graph: ArchitectureGraph = {
    nodes: [{ id: '0', label: 'Cliente', kind: 'client' }],
    edges: []
  }
  for (const label of data.services) {
    const item = SERVICES.find((x) => x.label === label)
    if (!item) return fail()
    graph.nodes.push({ id: String(graph.nodes.length), kind: item.kind, label, service: item.id })
  }
  for (const pair of data.links) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !pair.every((x) => Number.isInteger(x) && x >= 0 && x < graph.nodes.length) ||
      pair[1] === 0
    )
      fail()
    const [from, to] = pair.map(String)
    if (graph.edges.some((e) => e.from === from && e.to === to)) fail()
    graph.edges.push({ from, to })
  }
  const result = simulate(graph, defaults(graph))
  if (!result.scenarios || result.ignored.length) fail()
  return plan('Sugestão da IA', graph)
}
export const icons = {
  client: 'user',
  external: 'cloud',
  service: 'network',
  module: 'overview',
  queue: 'kafka',
  database: 'database',
  cache: 'redis'
} as const
