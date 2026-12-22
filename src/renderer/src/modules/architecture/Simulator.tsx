import { useEffect, useState } from 'react'
import type { Diagram } from '@shared/diagram'
import { DIAGRAM_TEMPLATES } from '../../content/diagram-templates'
import { Empty, ErrorBox } from '../../components/ui'
import { evaluate, volumes, type Profile } from './capacity'
import { newId } from './model/edit'
import { callKey, planOf, type Assumptions } from './model/simulation'
import { loadSimulator, saveSimulator, type SimulatorState } from './storage'
import './studio.css'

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
const LETTERS = ['A', 'B'] as const
const NONE: Assumptions = { profiles: {}, calls: {} }

interface SimulatorProps {
  projectId: string | null
  /** Todos os diagramas; só os de arquitetura entram na simulação */
  diagrams: Diagram[]
  /** Diagrama escolhido em outra tela para simular */
  chosen?: string
  onOpen: (diagram: Diagram) => void
  onCreate: (diagrams: Diagram[]) => Promise<void>
}

/** Estima carga e custo dos diagramas salvos. O desenho muda no editor; aqui só as premissas. */
export function Simulator(props: SimulatorProps): React.JSX.Element {
  const { projectId, chosen, onOpen, onCreate } = props
  const diagrams = props.diagrams.filter((item) => item.type !== 'usecase')
  const [state, setState] = useState<SimulatorState>(() => {
    const saved = loadSimulator(projectId)
    if (!chosen || saved.slots.includes(chosen)) return saved
    return { ...saved, slots: [chosen, saved.slots[1]] }
  })
  const [slot, select] = useState(chosen && state.slots[1] === chosen ? 1 : 0)
  const [stage, go] = useState<'inputs' | 'results'>('inputs')
  const [focus, show] = useState(2)
  const [blocked, setBlocked] = useState(false)
  const { perMinute, hours } = state
  useEffect(() => {
    // Um campo numérico vazio não é guardado
    const full = [perMinute, hours].every(Number.isFinite)
    if (full && !saveSimulator(projectId, state)) queueMicrotask(() => setBlocked(true))
  }, [projectId, state, perMinute, hours])

  const compared = state.slots.flatMap((id, i) => {
    const diagram = diagrams.find((item) => item.id === id)
    if (!diagram) return []
    const plan = planOf(diagram, state.assumptions[diagram.id])
    return [{ letter: LETTERS[i], diagram, plan, result: evaluate(plan, perMinute, hours) }]
  })

  if (diagrams.length === 0) {
    return (
      <div className="stack">
        <Empty title="Nenhuma arquitetura para simular">
          Crie um diagrama de arquitetura ou comece com dois exemplos já prontos para comparar.
        </Empty>
        <button
          className="button small accent"
          onClick={async () => {
            const examples = ['aws-containers', 'serverless'].map((id): Diagram => {
              const { name, type, drawing } = DIAGRAM_TEMPLATES.find((item) => item.id === id)!
              return { id: newId(), name, type, updatedAt: new Date().toISOString(), ...drawing() }
            })
            await onCreate(examples)
            setState({ ...state, slots: [examples[0].id, examples[1].id] })
          }}
        >
          Criar os dois exemplos
        </button>
      </div>
    )
  }

  const current = compared.find((item) => item.letter === LETTERS[slot]) ?? compared[0]
  return (
    <section className="aws-lab">
      <div className="lab-bar">
        {LETTERS.map((letter, i) => (
          <label key={letter} className="lab-slot">
            {letter}
            <select
              aria-label={`Arquitetura ${letter}`}
              value={diagrams.some((item) => item.id === state.slots[i]) ? state.slots[i]! : ''}
              onChange={(event) => {
                const slots: SimulatorState['slots'] = [...state.slots]
                slots[i] = event.target.value || null
                setState({ ...state, slots })
                select(i)
              }}
            >
              <option value="">{i === 0 ? 'Escolha um diagrama' : 'Sem comparação'}</option>
              {diagrams.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="segments">
          <button aria-pressed={stage === 'inputs'} onClick={() => go('inputs')}>
            Premissas
          </button>
          <button aria-pressed={stage === 'results'} onClick={() => go('results')}>
            Resultado
          </button>
        </div>
      </div>
      <p className="notice">
        <strong>Os preços e as capacidades são fictícios.</strong> Eles servem para comparar
        desenhos. Troque pelas suas medições e pelas tarifas da sua região. A simulação não acessa a
        AWS.
      </p>
      <ErrorBox>
        {blocked && 'Não foi possível salvar as premissas. Elas ficam só nesta sessão.'}
      </ErrorBox>
      {!current && <p className="hint">Escolha uma arquitetura para começar.</p>}
      {current && (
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
          </div>
          {compared.map(({ letter, result }) => (
            <ErrorBox key={letter}>
              {!result.scenarios
                ? `${letter} · ${result.error}`
                : result.ignored.length > 0 &&
                  `${letter} · Sem tráfego: ${result.ignored.map((n) => n.label).join(', ')}`}
            </ErrorBox>
          ))}
          {stage === 'inputs' ? (
            <>
              {compared.length > 1 && (
                <div className="segments" role="group" aria-label="Premissas de">
                  {compared.map(({ letter, diagram }) => (
                    <button
                      key={letter}
                      aria-pressed={current.letter === letter}
                      onClick={() => select(letter === 'A' ? 0 : 1)}
                    >
                      {letter} · {diagram.name}
                    </button>
                  ))}
                </div>
              )}
              <Inputs
                item={current}
                known={state.assumptions[current.diagram.id] ?? NONE}
                onChange={(known) =>
                  setState((previous) => ({
                    ...previous,
                    assumptions: { ...previous.assumptions, [current.diagram.id]: known }
                  }))
                }
              />
              <button className="button primary" onClick={() => go('results')}>
                Ver resultado
              </button>
            </>
          ) : (
            <Results
              compared={compared}
              focus={focus}
              show={show}
              onOpen={onOpen}
              onAdjust={(letter) => {
                select(letter === 'A' ? 0 : 1)
                go('inputs')
              }}
            />
          )}
        </>
      )}
    </section>
  )
}

interface Compared {
  letter: (typeof LETTERS)[number]
  diagram: Diagram
  plan: ReturnType<typeof planOf>
  result: ReturnType<typeof evaluate>
}

function Inputs({
  item: { diagram, plan: p },
  known,
  onChange
}: {
  item: Compared
  known: Assumptions
  onChange: (known: Assumptions) => void
}): React.JSX.Element {
  const { nodes, edges } = p.graph
  const assume = (change: Partial<Assumptions>): void => onChange({ ...known, ...change })
  const name = (id: string): string => {
    const i = nodes.findIndex((n) => n.id === id)
    return i + 1 + ' · ' + nodes[i]?.label
  }
  return (
    <>
      <label className="lab-entry">
        Por onde a carga entra
        <select value={p.entry} onChange={(e) => assume({ entry: e.target.value })}>
          {nodes.map((n) => (
            <option key={n.id} value={n.id}>
              {name(n.id)}
            </option>
          ))}
        </select>
      </label>
      <h2>Chamadas por ligação</h2>
      <p className="hint">
        Use 3 para três consultas por pedido, 0,2 para um acesso em 20% dos pedidos ou 0 para
        desativar o caminho.
      </p>
      <div className="lab-links">
        {edges.map((e, i) => (
          <div key={callKey(e.from, e.to)}>
            <Field
              label={name(e.from) + ' → ' + name(e.to)}
              value={p.calls[i]}
              set={(v) => assume({ calls: { ...known.calls, [callKey(e.from, e.to)]: v } })}
            />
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
            <details key={diagram.id + n.id}>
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
                      assume({
                        profiles: {
                          ...known.profiles,
                          [n.id]: { ...p.profiles[i], [k]: v }
                        }
                      })
                    }
                  />
                ))}
              </div>
            </details>
          )
      )}
    </>
  )
}

function Results({
  compared,
  focus,
  show,
  onOpen,
  onAdjust
}: {
  compared: Compared[]
  focus: number
  show: (index: number) => void
  onOpen: (diagram: Diagram) => void
  onAdjust: (letter: Compared['letter']) => void
}): React.JSX.Element {
  return (
    <>
      <div className="segments">
        {volumes.map((n, i) => (
          <button key={n} aria-pressed={focus === i} onClick={() => show(i)}>
            {num(n)} usuários
          </button>
        ))}
      </div>
      <div className="lab-results">
        {compared.map(({ result: r, plan: v, letter, diagram: item }) => {
          if (!r.scenarios) return null
          const s = r.scenarios[focus]
          const peak = s.peak
          return (
            <article key={letter}>
              <h2>
                {letter} · {v.name}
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
                      <td className={row.peak.ratio >= 1 ? 'over' : ''}>{pct(row.peak.ratio)}</td>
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
              <div className="toolbar">
                <button className="button small" onClick={() => onAdjust(letter)}>
                  Ajustar {letter}
                </button>
                <button className="button small" onClick={() => onOpen(item)}>
                  Abrir desenho
                </button>
              </div>
            </article>
          )
        })}
      </div>
      <details>
        <summary>Como interpretar as estimativas</summary>
        <p>
          O pico é a maior razão entre demanda e capacidade efetiva. A capacidade considera o menor
          limite entre operações, CPU e RAM. CPU e RAM acima de 100% indicam demanda sem
          atendimento. O tempo soma trabalho serial, inclusive assíncrono, dividido pela folga de
          cada serviço. Não representa o tempo de resposta medido. A partir de 100% não há previsão
          de tempo estável.
        </p>
        <p>
          O custo soma valores fixos, inclusive de serviços ociosos, e operações solicitadas nas
          horas de carga. Rede, armazenamento, descontos e escalabilidade automática precisam ser
          incorporados manualmente. Não é uma cotação AWS nem um teste real.
        </p>
      </details>
    </>
  )
}
