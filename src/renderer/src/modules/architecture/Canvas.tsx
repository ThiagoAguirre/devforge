import { Fragment, useRef, useState, type ReactNode } from 'react'
import type { NodeChangeset } from '@xyflow/react'
import { Icon } from '../../components/Icon'
import { edgeId, freeSpot, toFlow, type DiagramFlow, type DiagramNode } from '../../lib/flow'
import { useHistory } from '../../lib/history'
import { profile, type Plan } from './capacity'
import { Diagram } from './Diagram'
import { HistoryButtons } from './HistoryButtons'
import { ServiceIcon } from './ServiceIcon'
import { matches, serviceOf, SERVICE_GROUPS, SERVICES, type AwsService } from './services'

const MAX_NODES = 80

interface CanvasProps {
  plan: Plan
  change: (plan: Plan) => void
  /** Botões da tela, no fim da barra */
  actions: ReactNode
}

/**
 * O plano guarda o desenho. Aqui ficam só a seleção e a posição durante o arraste;
 * o que a pessoa conclui volta para o plano e entra no desfazer.
 */
export function Canvas({ plan: p, change, actions }: CanvasProps): React.JSX.Element {
  const { nodes, edges } = p.graph
  const [flow, setFlow] = useState<DiagramFlow | null>(null)
  const [filter, setFilter] = useState('')
  const map = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState<DiagramNode[]>(() => toFlow(p.graph).nodes)
  const [selectedEdges, setSelectedEdges] = useState<string[]>([])
  const [seen, setSeen] = useState(p.graph)
  if (seen !== p.graph) {
    setSeen(p.graph)
    // Mantém seleção e medidas das caixas que continuam no desenho
    setShown((current) => {
      const before = new Map(current.map((node) => [node.id, node]))
      return toFlow(p.graph).nodes.map((node) => ({ ...before.get(node.id), ...node }))
    })
  }
  const drawnEdges = toFlow(p.graph).edges.map((edge) => ({
    ...edge,
    selected: selectedEdges.includes(edge.id)
  }))
  const history = useHistory(p, (old) => change({ ...old, name: p.name }))
  const edit = (next: Partial<Plan>, tag?: string): void => {
    history.record(tag)
    change({ ...p, ...next })
  }

  const add = (item: AwsService, position?: { x: number; y: number }): void => {
    if (nodes.length >= MAX_NODES || !flow || !map.current) return
    const { kind, label, id: service } = item
    const place = position ?? freeSpot(flow, map.current.getBoundingClientRect(), shown)
    const node = { id: crypto.randomUUID(), kind, label, service, position: place }
    edit({
      graph: { nodes: [...nodes, node], edges },
      profiles: [...p.profiles, profile(kind)]
    })
  }

  const remove = (goneNodes: string[], goneEdges: string[]): void => {
    // A entrada recebe a carga do simulador e não pode sair
    const gone = new Set(goneNodes.filter((id) => id !== p.entry))
    const keep = edges.map(
      ({ from, to }) => !gone.has(from) && !gone.has(to) && !goneEdges.includes(edgeId(from, to))
    )
    if (gone.size === 0 && keep.every(Boolean)) return
    edit({
      graph: {
        nodes: nodes.filter((node) => !gone.has(node.id)),
        edges: edges.filter((_, i) => keep[i])
      },
      profiles: p.profiles.filter((_, i) => !gone.has(nodes[i].id)),
      calls: p.calls.filter((_, i) => keep[i])
    })
  }

  const connect = (from: string, to: string): void => {
    if (!from || !to || from === to || edges.some((e) => e.from === from && e.to === to)) return
    edit({ graph: { nodes, edges: [...edges, { from, to }] }, calls: [...p.calls, 1] })
  }

  const rename = (id: string, label: string): void =>
    edit(
      {
        graph: {
          edges,
          nodes: nodes.map((node) =>
            // Guarda o serviço antes de trocar o nome, para o ícone não mudar
            node.id === id ? { ...node, label, service: serviceOf(node)?.id } : node
          )
        }
      },
      'nome:' + id
    )

  const onNodesChange = (changes: NodeChangeset<DiagramNode>): void => {
    setShown((current) => changes.applyTo(current))
    // Fim do arraste ou movimento com as setas do teclado
    const moved = new Map(
      changes
        .getByType('position')
        .filter((item) => !item.dragging && item.position)
        .map((item) => [item.id, item.position!])
    )
    const position = (node: (typeof nodes)[number]): { x: number; y: number } | undefined =>
      moved.get(node.id) ?? shown.find((item) => item.id === node.id)?.position
    const changed = nodes.some((node) => {
      const [to, from] = [moved.get(node.id), node.position]
      return to && (to.x !== from?.x || to.y !== from?.y)
    })
    if (!changed) return
    edit(
      { graph: { edges, nodes: nodes.map((node) => ({ ...node, position: position(node) })) } },
      'mover'
    )
  }

  const groups = SERVICE_GROUPS.map((group) => ({
    ...group,
    services: group.services.filter((item) => matches(item, filter))
  })).filter((group) => group.services.length > 0)
  const selected = shown.filter((node) => node.selected).map((node) => node.id)
  const single = selected.length === 1 ? nodes.find((node) => node.id === selected[0]) : undefined
  const removable = selected.some((id) => id !== p.entry) || selectedEdges.length > 0

  return (
    <div className="aws-board">
      <aside aria-label="Serviços AWS">
        <input
          type="search"
          aria-label="Buscar serviço"
          placeholder="Buscar serviço"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {groups.map((group) => (
          <Fragment key={group.title}>
            <h3>{group.title}</h3>
            {group.services.map((item) => (
              <button
                key={item.id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/x-devforge', item.id)}
                onClick={() => add(item)}
              >
                <ServiceIcon kind={item.kind} label={item.label} service={item.id} size={26} />
                {item.label}
              </button>
            ))}
          </Fragment>
        ))}
        {groups.length === 0 && <p className="hint">Nenhum serviço com esse nome.</p>}
      </aside>
      <div className="aws-map">
        <div className="toolbar">
          <HistoryButtons {...history} />
          <button
            className="icon-button"
            aria-label="Excluir seleção"
            title="Excluir seleção (Delete)"
            disabled={!removable}
            onClick={() => remove(selected, selectedEdges)}
          >
            <Icon name="trash" size={17} />
          </button>
          <input
            aria-label="Nome da caixa"
            placeholder="Selecione uma caixa"
            maxLength={120}
            disabled={!single}
            value={single?.label ?? ''}
            onChange={(e) => single && rename(single.id, e.target.value)}
          />
          <div className="toolbar end">{actions}</div>
        </div>
        <div
          className="diagram-drop"
          ref={map}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            const id = e.dataTransfer.getData('application/x-devforge')
            const item = SERVICES.find((service) => service.id === id)
            if (item && flow) add(item, flow.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
          }}
        >
          <Diagram
            nodes={shown}
            edges={drawnEdges}
            onInit={setFlow}
            onNodesChange={onNodesChange}
            onEdgesChange={(changes) =>
              setSelectedEdges((current) => {
                const next = new Set(current)
                for (const item of changes.getByType('select')) {
                  if (item.selected) next.add(item.id)
                  else next.delete(item.id)
                }
                return [...next]
              })
            }
            onConnect={(e) => connect(e.source, e.target)}
            // O plano decide o que sai: a entrada fica com suas ligações, e a carga acompanha
            onBeforeDelete={async () => {
              remove(selected, selectedEdges)
              return false
            }}
            deleteKeyCode={['Delete', 'Backspace']}
            edgesReconnectable={false}
          />
        </div>
        <p className="hint">
          Arraste ou clique em um serviço para adicionar. Para ligar, puxe da base de uma caixa até
          o topo de outra.
        </p>
      </div>
    </div>
  )
}
