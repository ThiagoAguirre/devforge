import { useEffect, useMemo, useState } from 'react'
import type { ArchitectureGraph } from '@shared/architecture'
import { TEMPLATES } from '../../content/templates'
import { layout } from '../../lib/graph'
import { ErrorBox } from '../../components/ui'
import { Canvas } from './Canvas'
import { evaluate, parseDesign, plan, volumes, type Plan, type Profile } from './capacity'
import { SERVICES } from './services'
import { studioKey } from './storage'
import './studio.css'

const models = TEMPLATES.filter((t) => t.id.startsWith('aws-') || t.id === 'serverless')
const empty: ArchitectureGraph = {
  nodes: [{ id: 'client', kind: 'client', label: 'Cliente' }],
  edges: []
}
function positioned(p: Plan): Plan {
  const positions = layout(p.graph)
  return {
    ...p,
    graph: {
      ...p.graph,
      nodes: p.graph.nodes.map((n) => ({ ...n, position: positions.get(n.id) }))
    }
  }
}
function fromModel(i: number): Plan {
  const t = models[i]
  return positioned(plan(t?.name ?? 'Personalizada', t?.graph ?? empty))
}
interface StudioState {
  /** Alternativas A e B */
  plans: Plan[]
  brief: string
  usage: string
  perMinute: number
  hours: number
}
const initial = (): StudioState => ({
  plans: [fromModel(0), fromModel(models.length - 1)],
  brief: '',
  usage: '',
  perMinute: 12,
  hours: 160
})
function restore(key: string): StudioState {
  try {
    const state = JSON.parse(localStorage.getItem(key) ?? 'null') as StudioState
    if (
      state?.plans.length === 2 &&
      state.plans.every(
        (p) =>
          Array.isArray(p.graph.nodes) &&
          p.graph.nodes.length > 0 &&
          p.profiles.length === p.graph.nodes.length &&
          p.calls.length === p.graph.edges.length
      )
    )
      return state
  } catch {
    /* Dados locais indisponíveis */
  }
  return initial()
}
/** null enquanto algum campo numérico está vazio. */
function toJson(state: StudioState): string | null {
  try {
    return JSON.stringify(state, (_, value: unknown) => {
      if (typeof value === 'number' && !Number.isFinite(value)) throw new RangeError()
      return value
    })
  } catch {
    return null
  }
}
function num(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}
const pct = (n: number): string => num(n * 100) + '%'
const fields: Record<keyof Profile, string> = {
  ops: 'Capacidade (op/s)',
  ms: 'Tempo por operação (ms)',
  cores: 'vCPU',
  cpuMs: 'CPU (ms/op)',
  ram: 'RAM total (MiB)',
  base: 'RAM em repouso (MiB)',
  mb: 'MiB por operação ativa',
  fixed: 'US$ fixos/mês',
  million: 'US$ por milhão de ops'
}
function Field({
  label,
  value,
  set
}: {
  label: string
  value: number
  set: (v: number) => void
}): React.JSX.Element {
  return (
    <label>
      {label}
      <input
        type="number"
        min="0"
        step="any"
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </label>
  )
}
const letters = ['A', 'B']
const stages = ['Produto', 'Desenho', 'Premissas', 'Comparação']
export function Studio({
  projectId,
  onUse
}: {
  projectId: string | null
  onUse: (g: ArchitectureGraph) => void
}): React.JSX.Element {
  const key = studioKey(projectId)
  const [state, setState] = useState(() => restore(key))
  const [slot, select] = useState(0)
  const [stage, go] = useState(0)
  const [focus, show] = useState(2)
  const [error, warn] = useState('')
  const [pending, wait] = useState('')
  const [proposal, propose] = useState<Plan>()
  const { plans, brief, usage, perMinute, hours } = state
  const p = plans[slot]
  const { nodes, edges } = p.graph
  const change = (next: Plan): void =>
    setState((prev) => ({ ...prev, plans: prev.plans.map((v, i) => (i === slot ? next : v)) }))
  const replace = (next: Plan): void => {
    if (!confirm('Substituir o desenho e as premissas de ' + letters[slot] + '?')) return
    change(next)
    go(1)
    propose(undefined)
    warn('')
  }
  const json = useMemo(() => toJson(state), [state])
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    if (json === null) return
    try {
      localStorage.setItem(key, json)
    } catch {
      queueMicrotask(() => setBlocked(true))
    }
  }, [key, json])
  const storage =
    json === null
      ? 'Complete os campos numéricos para salvar.'
      : blocked && 'Não foi possível salvar. As mudanças ficarão nesta sessão.'
  const ask = async (): Promise<void> => {
    const id = crypto.randomUUID()
    wait(id)
    warn('')
    propose(undefined)
    try {
      const text = [
        'Escolha uma arquitetura para o produto e o uso descritos. Use somente os nomes exatos deste catálogo:',
        JSON.stringify(SERVICES.filter((item) => !item.support).map((item) => item.label)),
        'Formato {"services":["API Gateway","AWS Lambda"],"links":[[0,1],[1,2]]}. Zero é o cliente. Serviços numerados a partir de 1 em ordem. Até 20 serviços. Todos alcançáveis, sem ciclos. Sem Markdown.',
        JSON.stringify({
          produto: brief,
          uso: usage,
          requisicoesPorMinutoPorUsuario: perMinute,
          usuarios: volumes
        })
      ].join('\n')
      const response = await window.devforge.ai.ask(
        { mode: 'architecture', projectId: null, text, history: [] },
        id
      )
      if (!response.ok) {
        warn(response.error)
        return
      }
      propose(positioned(parseDesign(response.value.text)))
    } catch {
      warn('Não foi possível validar o desenho da IA. Tente novamente ou use um modelo.')
    } finally {
      wait('')
    }
  }
  const results = plans.map((v) => evaluate(v, perMinute, hours))
  const name = (id: string): string => {
    const i = nodes.findIndex((n) => n.id === id)
    return i + 1 + ' · ' + nodes[i]?.label
  }
  return (
    <section className="aws-lab">
      <div className="lab-bar">
        <div className="segments">
          {stages.map((s, i) => (
            <button key={s} aria-pressed={stage === i} onClick={() => go(i)}>
              {i + 1}. {s}
            </button>
          ))}
        </div>
        <div className="segments" role="group" aria-label="Alternativa">
          {letters.map((l, i) => (
            <button
              key={l}
              aria-pressed={slot === i}
              title={'Arquitetura ' + l + ': ' + plans[i].name}
              onClick={() => select(i)}
            >
              {l}
            </button>
          ))}
        </div>
        <input
          className="lab-name"
          aria-label={'Nome da arquitetura ' + letters[slot]}
          value={p.name}
          maxLength={80}
          onChange={(e) => change({ ...p, name: e.target.value })}
        />
        <button
          className="button small"
          onClick={() => {
            if (
              confirm(
                'Sobrescrever ' + letters[1 - slot] + ' com uma cópia de ' + letters[slot] + '?'
              )
            ) {
              setState({ ...state, plans: plans.map(() => p) })
              select(1 - slot)
            }
          }}
        >
          Duplicar em {letters[1 - slot]}
        </button>
      </div>
      <ErrorBox>{storage || error}</ErrorBox>
      {stage === 0 && (
        <>
          <div className="lab-intro">
            <div>
              <h2>O que você vai desenvolver?</h2>
              <label>
                Produto
                <textarea
                  maxLength={2000}
                  value={brief}
                  placeholder="Ex. Loja com busca, carrinho e pagamento"
                  onChange={(e) => {
                    setState({ ...state, brief: e.target.value })
                    propose(undefined)
                  }}
                />
              </label>
              <label>
                Como as pessoas vão usar o sistema?
                <textarea
                  maxLength={2000}
                  value={usage}
                  placeholder="Ex. Consultas ao catálogo, upload de fotos e picos nas promoções"
                  onChange={(e) => {
                    setState({ ...state, usage: e.target.value })
                    propose(undefined)
                  }}
                />
              </label>
              <p className="hint">
                Descrição salva neste dispositivo. Ao pedir uma sugestão, o agente Claude Code ou
                Codex recebe o texto e o perfil de carga. Evite dados sensíveis.
              </p>
              <div className="toolbar">
                <button
                  className="button primary small"
                  disabled={!!pending || !brief.trim() || !usage.trim()}
                  onClick={ask}
                >
                  {pending ? 'Gerando…' : 'Sugerir com IA'}
                </button>
                {pending && (
                  <button
                    className="text-button"
                    onClick={() => void window.devforge.requests.cancel(pending)}
                  >
                    Cancelar
                  </button>
                )}
                <button className="button small" onClick={() => go(1)}>
                  Editar desenho
                </button>
              </div>
              {proposal && (
                <div className="notice">
                  {proposal.graph.nodes.map((n) => n.label).join(' · ')}{' '}
                  <button className="button small" onClick={() => replace(proposal)}>
                    Aplicar em {letters[slot]}
                  </button>
                </div>
              )}
            </div>
            <div>
              <h2>Comece com um modelo</h2>
              {models.map((t, i) => (
                <button className="lab-model" key={t.id} onClick={() => replace(fromModel(i))}>
                  <strong>{t.name}</strong>
                  <small>{t.summary}</small>
                </button>
              ))}
              <div className="toolbar">
                <button className="button small" onClick={() => replace(fromModel(-1))}>
                  Em branco
                </button>
                <button
                  className="button small"
                  onClick={async () => {
                    const res = await window.devforge.architecture.draft(projectId)
                    if (!res.ok) return warn(res.error)
                    if (!res.value.nodes.length) return warn('Rascunho vazio.')
                    replace(positioned(plan('Meu rascunho', res.value)))
                  }}
                >
                  Importar rascunho
                </button>
              </div>
            </div>
          </div>
        </>
      )}
      {stage === 1 && (
        <Canvas
          key={slot}
          plan={p}
          change={change}
          actions={
            <>
              <button className="button small" onClick={() => onUse(p.graph)}>
                Copiar para rascunho
              </button>
              <button className="button primary small" onClick={() => go(2)}>
                Configurar carga
              </button>
            </>
          }
        />
      )}
      {stage >= 2 && (
        <>
          <div className="lab-inputs">
            <Field
              label="Requisições por usuário/min"
              value={perMinute}
              set={(v) => setState({ ...state, perMinute: v })}
            />
            <Field
              label="Horas de carga por mês"
              value={hours}
              set={(v) => setState({ ...state, hours: v })}
            />
            <label>
              Entrada de {letters[slot]}
              <select value={p.entry} onChange={(e) => change({ ...p, entry: e.target.value })}>
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {name(n.id)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="hint">
            Carga comum a A e B. Capacidades e preços fictícios editáveis. Substitua por medições e
            tarifas da sua região. Esta simulação local não acessa a AWS.
          </p>
          {results.map((r, i) => (
            <ErrorBox key={i}>
              {!r.scenarios
                ? letters[i] + ' · ' + r.error
                : r.ignored?.length
                  ? letters[i] + ' · Sem tráfego: ' + r.ignored.map((n) => n.label).join(', ')
                  : null}
            </ErrorBox>
          ))}
        </>
      )}
      {stage === 2 && (
        <>
          <h2>Chamadas por ligação</h2>
          <p className="hint">
            Use 3 para três consultas por pedido, 0,2 para um acesso em 20% dos pedidos ou 0 para
            desativar o caminho.
          </p>
          <div className="lab-links">
            {edges.map((e, i) => (
              <div key={i}>
                <Field
                  label={name(e.from) + ' → ' + name(e.to)}
                  value={p.calls[i]}
                  set={(v) => change({ ...p, calls: p.calls.map((x, j) => (j === i ? v : x)) })}
                />
                <button
                  className="icon-button"
                  aria-label={'Remover ligação ' + (i + 1)}
                  onClick={() =>
                    change({
                      ...p,
                      graph: { nodes, edges: edges.filter((_, j) => i !== j) },
                      calls: p.calls.filter((_, j) => i !== j)
                    })
                  }
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <h2>Capacidade e custo por serviço</h2>
          <p className="hint">
            Valores totais do serviço. Deixe CPU ou RAM em zero em todos os campos correspondentes
            quando não se aplicarem.
          </p>
          {nodes.map(
            (n, i) =>
              n.kind !== 'client' && (
                <details key={slot + n.id}>
                  <summary>
                    {name(n.id)} · {p.profiles[i].ops} op/s
                  </summary>
                  <div className="lab-inputs">
                    {(Object.keys(fields) as (keyof Profile)[]).map((k) => (
                      <Field
                        key={k}
                        label={fields[k]}
                        value={p.profiles[i][k]}
                        set={(v) =>
                          change({
                            ...p,
                            profiles: p.profiles.map((x, j) => (i === j ? { ...x, [k]: v } : x))
                          })
                        }
                      />
                    ))}
                  </div>
                </details>
              )
          )}
          <button className="button primary" onClick={() => go(3)}>
            Comparar arquiteturas
          </button>
        </>
      )}
      {stage === 3 && (
        <>
          <div className="segments">
            {volumes.map((n, i) => (
              <button key={n} aria-pressed={focus === i} onClick={() => show(i)}>
                {num(n)} usuários
              </button>
            ))}
          </div>
          <div className="lab-results">
            {results.map((r, i) => {
              if (!r.scenarios) return null
              const s = r.scenarios[focus],
                v = plans[i],
                peak = s.peak
              return (
                <article key={i}>
                  <h2>
                    {letters[i]} · {v.name}
                  </h2>
                  <p className={peak.ratio >= 1 ? 'over' : ''}>
                    {peak.ratio >= 1 ? 'Saturação' : 'Maior demanda relativa'} ·{' '}
                    {v.graph.nodes[peak.i].label} · {pct(peak.ratio)} ({peak.reason})
                  </p>
                  <p className="hint">
                    Limite teórico perto de {num(r.limit)} usuários. {num(s.rate)} req/s no cenário
                    selecionado.
                  </p>
                  <table>
                    <thead>
                      <tr>
                        <th>Usuários</th>
                        <th>Pico</th>
                        <th>Tempo (ms)</th>
                        <th>US$/mês</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.scenarios.map((row, j) => (
                        <tr key={j} className={focus === j ? 'chosen' : ''}>
                          <td>{num(row.users)}</td>
                          <td className={row.peak.ratio >= 1 ? 'over' : ''}>
                            {pct(row.peak.ratio)}
                          </td>
                          <td>{row.latency === null ? 'Saturado' : num(row.latency)}</td>
                          <td>{num(row.cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <h3>Demanda por serviço</h3>
                  {s.rows.map((row) => (
                    <div className="lab-row" key={row.i}>
                      <strong>
                        {row.i + 1} · {v.graph.nodes[row.i].label}
                      </strong>{' '}
                      · {num(row.demand)} op/s · {pct(row.ratio)}
                      <progress max="1" value={Math.min(1, row.ratio)} />
                      <small>
                        CPU {v.profiles[row.i].cores ? pct(row.cpu) : '—'} · RAM{' '}
                        {v.profiles[row.i].ram ? pct(row.memory) : '—'} · US$ {num(row.cost)}
                      </small>
                    </div>
                  ))}
                  <p className="notice">
                    Para manter o pico em até 80%, {v.graph.nodes[peak.i].label} precisa de{' '}
                    {num(Math.ceil(peak.demand / 0.8))} op/s efetivas.{' '}
                    {peak.ratio <= 0.8
                      ? 'Há margem neste cenário.'
                      : peak.reason === 'CPU'
                        ? 'Revise o tempo de CPU ou aumente as vCPUs.'
                        : peak.reason === 'RAM'
                          ? 'Revise a memória por operação ou amplie a RAM.'
                          : 'Reduza chamadas ou aumente a capacidade.'}
                  </p>
                  <button
                    className="button small"
                    onClick={() => {
                      select(i)
                      go(2)
                    }}
                  >
                    Ajustar {letters[i]}
                  </button>
                </article>
              )
            })}
          </div>
          <details>
            <summary>Como interpretar as estimativas</summary>
            <p>
              O pico é a maior razão entre demanda e capacidade efetiva. A capacidade considera o
              menor limite entre operações, CPU e RAM. CPU e RAM acima de 100% indicam demanda sem
              atendimento. O tempo soma trabalho serial, inclusive assíncrono, dividido pela folga
              de cada serviço. Não representa o tempo de resposta medido. A partir de 100% não há
              previsão de tempo estável.
            </p>
            <p>
              O custo soma valores fixos, inclusive de serviços ociosos, e operações solicitadas nas
              horas de carga. Rede, armazenamento, descontos e escalabilidade automática precisam
              ser incorporados manualmente. Não é uma cotação AWS nem um teste real.
            </p>
          </details>
        </>
      )}
    </section>
  )
}
