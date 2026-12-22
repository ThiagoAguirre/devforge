import { useState } from 'react'
import { type ReactFlowInstance, type Edge } from '@xyflow/react'
import { ServiceIcon } from './ServiceIcon'
import { toFlow, type DiagramNode } from '../../lib/flow'
import { Diagram } from './Diagram'
import { products, profile, type Plan } from './capacity'

export function Canvas({
  plan: p,
  change
}: {
  plan: Plan
  change: (plan: Plan) => void
}): React.JSX.Element {
  const [flow, setFlow] = useState<ReactFlowInstance<DiagramNode, Edge> | null>(null)
  const [filter, setFilter] = useState('')
  const { nodes, edges } = p.graph
  const add = (index: number, pos?: { x: number; y: number }): void => {
    const item = products[index]
    if (!item || nodes.length >= 80) return
    const [kind, label] = item
    const position = pos ?? { x: 0, y: Math.max(0, ...nodes.map((n) => n.position?.y ?? 0)) + 120 }
    const node = { id: crypto.randomUUID(), kind, label, position }
    change({
      ...p,
      graph: { nodes: [...nodes, node], edges },
      profiles: [...p.profiles, profile(kind)]
    })
  }
  const remove = (id: string): void => {
    const keep = edges.map((e) => e.from !== id && e.to !== id)
    change({
      ...p,
      graph: { nodes: nodes.filter((n) => n.id !== id), edges: edges.filter((_, i) => keep[i]) },
      profiles: p.profiles.filter((_, i) => nodes[i].id !== id),
      calls: p.calls.filter((_, i) => keep[i])
    })
  }
  const connect = (from: string, to: string): void => {
    if (!from || !to || from === to || edges.some((e) => e.from === from && e.to === to)) return
    change({ ...p, graph: { nodes, edges: [...edges, { from, to }] }, calls: [...p.calls, 1] })
  }
  const drawing = toFlow(p.graph)
  return (
    <div className="aws-board">
      <aside>
        <strong>Serviços AWS</strong>
        <input
          type="search"
          aria-label="Buscar serviço"
          placeholder="Buscar serviço"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {products.map(
          ([kind, label], i) =>
            label.toLowerCase().includes(filter.toLowerCase()) && (
              <button
                key={label}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/x-devforge', String(i))}
                onClick={() => add(i)}
              >
                <ServiceIcon kind={kind} label={label} size={16} />
                {label}
              </button>
            )
        )}
      </aside>
      <div
        className="aws-map"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const data = e.dataTransfer.getData('application/x-devforge')
          if (data && flow)
            add(Number(data), flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
        }}
      >
        <Diagram
          key={JSON.stringify([nodes.map((n) => n.id), edges])}
          defaultNodes={drawing.nodes}
          defaultEdges={drawing.edges}
          onInit={setFlow}
          onNodeDragStop={(_, node, moved) => {
            const positions = new Map([...moved, node].map((n) => [n.id, n.position]))
            change({
              ...p,
              graph: {
                edges,
                nodes: nodes.map((n) => ({ ...n, position: positions.get(n.id) ?? n.position }))
              }
            })
          }}
          onConnect={(e) => connect(e.source, e.target)}
          deleteKeyCode={null}
          edgesReconnectable={false}
        />
      </div>
      <div className="toolbar">
        <span className="hint">
          Arraste ou clique para adicionar. Ligue a base de uma caixa ao topo de outra.
        </span>
        <select
          aria-label="Remover serviço"
          value=""
          onChange={(e) => {
            if (confirm('Remover o serviço e suas ligações?')) remove(e.target.value)
          }}
        >
          <option value="">Remover serviço…</option>
          {nodes.map(
            (n, i) =>
              n.id !== p.entry && (
                <option key={n.id} value={n.id}>
                  {i + 1} · {n.label}
                </option>
              )
          )}
        </select>
      </div>
    </div>
  )
}
