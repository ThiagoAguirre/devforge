import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addEdge, useEdgesState, useNodesState, type Edge, type NodeChangeset } from '@xyflow/react'
import { NODE_KINDS, type ArchitectureGraph, type NodeKind } from '@shared/architecture'
import { ErrorBox } from '../../components/ui'
import { freeSpot, toFlow, type DiagramFlow, type DiagramNode } from '../../lib/flow'
import { toMermaid } from '../../lib/graph'
import { useHistory } from '../../lib/history'
import { Diagram } from './Diagram'
import { HistoryButtons } from './HistoryButtons'
import { serviceOf } from './services'

const SAVE_DELAY_MS = 500

const toGraph = (nodes: DiagramNode[], edges: Edge[]): ArchitectureGraph => ({
  nodes: nodes.map(({ id, data, position }) => ({ id, ...data, position })),
  edges: edges.map((edge) => ({
    from: edge.source,
    to: edge.target,
    ...(edge.label ? { label: String(edge.label) } : {})
  }))
})

interface DraftProps {
  projectId: string | null
  initial: ArchitectureGraph
}

export function Draft({ projectId, initial }: DraftProps): React.JSX.Element {
  const start = useMemo(() => toFlow(initial), [initial])
  const [nodes, setNodes, onNodesChange] = useNodesState<DiagramNode>(start.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [flow, setFlow] = useState<DiagramFlow | null>(null)
  const board = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const history = useHistory({ nodes, edges }, (old) => {
    setNodes(old.nodes)
    setEdges(old.edges)
  })
  const selected = nodes.filter((node) => node.selected)
  const selectedEdge = edges.find((edge) => edge.selected)

  // Salva sozinho pouco depois da última mudança, e ao sair da tela
  const saved = useRef(JSON.stringify(toGraph(start.nodes, start.edges)))
  const latest = useRef<string | null>(null)
  const save = useCallback(async (): Promise<void> => {
    const text = latest.current
    if (text === null || text === saved.current) return
    const result = await window.devforge.architecture.saveDraft(projectId, JSON.parse(text))
    if (result.ok) saved.current = text
    setError(result.ok ? null : `Não consegui salvar o rascunho: ${result.error}`)
  }, [projectId])
  useEffect(() => {
    latest.current = JSON.stringify(toGraph(nodes, edges))
    const timer = setTimeout(save, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [nodes, edges, save])
  useEffect(() => () => void save(), [save])

  const add = (kind: NodeKind, label: string): void => {
    if (!flow || !board.current) return
    const position = freeSpot(flow, board.current.getBoundingClientRect(), nodes)
    history.record()
    setNodes((list) => [
      ...list.map((node) => ({ ...node, selected: false })),
      {
        id: crypto.randomUUID(),
        type: 'box',
        position,
        data: { label, kind },
        selected: true
      }
    ])
  }

  const rename = (label: string): void => {
    history.record('nome:' + selected[0].id)
    setNodes((list) =>
      list.map((node) =>
        // Guarda o serviço antes de trocar o nome, para o ícone não mudar
        node.selected
          ? { ...node, data: { ...node.data, label, service: serviceOf(node.data)?.id } }
          : node
      )
    )
  }

  const changeKind = (kind: NodeKind): void => {
    history.record()
    setNodes((list) =>
      list.map((node) => (node.selected ? { ...node, data: { ...node.data, kind } } : node))
    )
  }

  /** O arraste é guardado quando começa; as setas do teclado movem sem arrastar. */
  const changeNodes = (changes: NodeChangeset<DiagramNode>): void => {
    if (!dragging.current && changes.getByType('position').some((item) => !item.dragging)) {
      history.record('mover')
    }
    onNodesChange(changes)
  }
  const startDrag = (): void => {
    dragging.current = true
    history.record()
  }
  const endDrag = (): void => {
    dragging.current = false
  }

  const removeSelected = (): void => {
    history.record()
    const gone = new Set(selected.map((node) => node.id))
    setNodes((list) => list.filter((node) => !gone.has(node.id)))
    setEdges((list) =>
      list.filter((edge) => !edge.selected && !gone.has(edge.source) && !gone.has(edge.target))
    )
  }

  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(toMermaid(toGraph(nodes, edges)))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <div className="toolbar">
        <HistoryButtons {...history} />
        <select
          aria-label="Adicionar caixa"
          value=""
          onChange={(event) => {
            const kind = NODE_KINDS.find((item) => item.id === event.target.value)
            if (kind) add(kind.id, kind.label)
          }}
        >
          <option value="">Adicionar…</option>
          {NODE_KINDS.map((kind) => (
            <option key={kind.id} value={kind.id}>
              {kind.label}
            </option>
          ))}
        </select>
        {selected.length === 1 && (
          <>
            <input
              aria-label="Nome da caixa"
              maxLength={120}
              value={selected[0].data.label}
              onChange={(event) => rename(event.target.value)}
            />
            <select
              aria-label="Tipo da caixa"
              value={selected[0].data.kind}
              onChange={(event) => changeKind(event.target.value as NodeKind)}
            >
              {NODE_KINDS.map((kind) => (
                <option key={kind.id} value={kind.id}>
                  {kind.label}
                </option>
              ))}
            </select>
          </>
        )}
        {(selected.length > 0 || selectedEdge) && (
          <button className="button small" onClick={removeSelected}>
            Excluir
          </button>
        )}
        {nodes.length > 0 && (
          <button className="button small end" onClick={copy}>
            {copied ? 'Copiado' : 'Copiar como Mermaid'}
          </button>
        )}
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="diagram-drop" ref={board}>
        <Diagram
          onInit={setFlow}
          nodes={nodes}
          edges={edges}
          onNodesChange={changeNodes}
          onEdgesChange={onEdgesChange}
          onNodeDragStart={startDrag}
          onNodeDragStop={endDrag}
          onSelectionDragStart={startDrag}
          onSelectionDragStop={endDrag}
          onConnect={(connection) => {
            history.record()
            setEdges((list) => addEdge(connection, list))
          }}
          onBeforeDelete={async (gone) => {
            if (gone.nodes.length + gone.edges.length > 0) history.record()
            return true
          }}
          deleteKeyCode={['Delete', 'Backspace']}
        />
      </div>
      <p className="hint">
        Arraste do ponto de baixo de uma caixa até o de cima de outra para ligar as duas. Salva
        sozinho.
      </p>
    </>
  )
}
