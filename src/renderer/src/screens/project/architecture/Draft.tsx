import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  addEdge,
  useEdgesState,
  useNodesState,
  type Edge,
  type ReactFlowInstance
} from '@xyflow/react'
import { NODE_KINDS, type ArchitectureGraph, type NodeKind } from '@shared/architecture'
import { ErrorBox } from '../../../components/ui'
import { toFlow, type DiagramNode } from '../../../lib/flow'
import { toMermaid } from '../../../lib/graph'
import { Diagram } from './Diagram'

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
  projectId: string
  initial: ArchitectureGraph
}

export function Draft({ projectId, initial }: DraftProps): React.JSX.Element {
  const start = useMemo(() => toFlow(initial), [initial])
  const [nodes, setNodes, onNodesChange] = useNodesState<DiagramNode>(start.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [flow, setFlow] = useState<ReactFlowInstance<DiagramNode, Edge> | null>(null)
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
    const lowest = Math.max(-80, ...nodes.map((node) => node.position.y))
    setNodes((list) => [
      ...list.map((node) => ({ ...node, selected: false })),
      {
        id: crypto.randomUUID(),
        type: 'box',
        position: { x: 0, y: lowest + 100 },
        data: { label, kind },
        selected: true
      }
    ])
    // Espera a caixa nova ser desenhada para trazê-la para a vista
    setTimeout(() => void flow?.fitView({ maxZoom: 1, padding: '36px', duration: 200 }), 50)
  }

  const change = (data: Partial<DiagramNode['data']>): void =>
    setNodes((list) =>
      list.map((node) => (node.selected ? { ...node, data: { ...node.data, ...data } } : node))
    )

  const removeSelected = (): void => {
    const gone = new Set(selected.map((node) => node.id))
    setNodes((list) => list.filter((node) => !gone.has(node.id)))
    setEdges((list) =>
      list.filter((edge) => !edge.selected && !gone.has(edge.source) && !gone.has(edge.target))
    )
  }

  const exportDiagram = (): void => {
    const url = URL.createObjectURL(
      new Blob([toMermaid(toGraph(nodes, edges))], { type: 'text/plain;charset=utf-8' })
    )
    const link = document.createElement('a')
    link.href = url
    link.download = 'arquitetura.mmd'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(toMermaid(toGraph(nodes, edges)))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <div className="toolbar">
        <button className="button small" onClick={exportDiagram} disabled={!nodes.length}>
          Baixar .mmd
        </button>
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
              onChange={(event) => change({ label: event.target.value })}
            />
            <select
              aria-label="Tipo da caixa"
              value={selected[0].data.kind}
              onChange={(event) => change({ kind: event.target.value as NodeKind })}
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
      <Diagram
        onInit={setFlow}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={(connection) => setEdges((list) => addEdge(connection, list))}
        deleteKeyCode={['Delete', 'Backspace']}
      />
      <p className="hint">
        Arraste do ponto de baixo de uma caixa até o de cima de outra para ligar as duas. Salva
        sozinho.
      </p>
    </>
  )
}
