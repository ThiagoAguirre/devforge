import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { NodeChangeset } from '@xyflow/react'
import type { Diagram, DiagramEdge, DiagramNode, Drawing, Side } from '@shared/diagram'
import { Icon } from '../../components/Icon'
import { ErrorBox } from '../../components/ui'
import { freeSpot, rectsOf, toFlow, type DiagramFlow, type FlowNode } from '../../lib/flow'
import { isTyping, useHistory } from '../../lib/history'
import { CodeDialog, type CodeTarget } from './CodeDialog'
import { exportDiagram, type ExportFormat } from './export'
import { HistoryButtons } from './HistoryButtons'
import { arrange, type Direction } from './model/arrange'
import { arrangeUseCases } from './model/arrange-use-cases'
import { relationFor } from './model/check'
import {
  addNode,
  align,
  connect,
  MAX_NODES,
  moveTo,
  newId,
  paste,
  pick,
  remove,
  updateEdge,
  updateNode,
  wrap,
  type Alignment
} from './model/edit'
import { centerOf, rectOf, sizeOf, type Point } from './model/geometry'
import { DRAG_TYPE, Palette } from './Palette'
import { findItem, typeLabel, type PaletteItem } from './palette-items'
import { Properties } from './Properties'
import { NamingContext } from './naming'
import { Board } from './Viewer'
import './studio.css'

const SAVE_DELAY_MS = 500

// Vale para todos os diagramas, então dá para copiar de um e colar em outro
let clipboard: Drawing | null = null

interface EditorProps {
  projectId: string | null
  initial: Diagram
  /** Outros diagramas, para ligar casos de uso às peças que os atendem */
  others: Diagram[]
  onClose: () => void
  /** Ausente em casos de uso */
  onSimulate?: () => void
}

/**
 * O desenho guardado é a fonte de tudo. `shown` tem só a seleção e a posição durante o
 * arraste; o que a pessoa conclui volta para o desenho e entra no desfazer.
 */
export function Editor(props: EditorProps): React.JSX.Element {
  const { projectId, initial, others, onClose, onSimulate } = props
  const [name, setName] = useState(initial.name)
  const [drawing, setDrawing] = useState<Drawing>({ nodes: initial.nodes, edges: initial.edges })
  const [flow, setFlow] = useState<DiagramFlow | null>(null)
  const [selection, setSelection] = useState<{ edges: string[] }>({ edges: [] })
  const [naming, setNaming] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const [code, setCode] = useState<CodeTarget | null>(null)
  const board = useRef<HTMLDivElement>(null)

  const drawn = useMemo(() => toFlow(drawing), [drawing])
  const [shown, setShown] = useState(drawn.nodes)
  const [seen, setSeen] = useState(drawn)
  if (seen !== drawn) {
    setSeen(drawn)
    // Mantém seleção e medidas das peças que continuam no desenho
    const before = new Map(shown.map((node) => [node.id, node]))
    setShown(
      drawn.nodes.map((node) => {
        const { selected, measured } = before.get(node.id) ?? {}
        return { ...node, selected, measured }
      })
    )
  }
  const latestShown = useRef(shown)
  useEffect(() => {
    latestShown.current = shown
  }, [shown])

  const history = useHistory(drawing, setDrawing)
  const { record } = history
  const edit = (next: Drawing, tag?: string): void => {
    if (next === drawing) return
    record(tag)
    setDrawing(next)
  }

  const diagram = useMemo<Diagram>(
    () => ({ ...initial, ...drawing, name: name.trim() || initial.name }),
    [initial, drawing, name]
  )
  const { save, error } = useAutosave(projectId, diagram, initial)

  const selected = shown.filter((node) => node.selected).map((node) => node.id)
  const select = (nodes: string[], edges: string[] = []): void => {
    setShown((current) => current.map((node) => ({ ...node, selected: nodes.includes(node.id) })))
    setSelection({ edges })
  }
  /** Depois de desenhar as peças novas, deixa só elas escolhidas. */
  const selectLater = (ids: string[]): void => {
    setTimeout(() => select(ids), 0)
  }

  const add = (item: PaletteItem, position?: Point): void => {
    if (!flow || !board.current) return
    if (drawing.nodes.length >= MAX_NODES) {
      setNotice({ text: `Cada diagrama tem até ${MAX_NODES} peças.`, error: true })
      return
    }
    const node: DiagramNode = { id: newId(), x: 0, y: 0, ...item.make }
    if (node.kind === 'group') Object.assign(node, sizeOf(node))
    const target = drawing.nodes.find((n) => n.id === selected[0] && n.kind === 'group')
    const view = board.current.getBoundingClientRect()
    const middle = flow.screenToFlowPosition({
      x: view.x + view.width / 2,
      y: view.y + view.height / 2
    })
    const { width, height } = sizeOf(node)
    const at = position
      ? { x: Math.round(position.x - width / 2), y: Math.round(position.y - height / 2) }
      : freeSpot(
          // Com um grupo escolhido, a peça nova já entra nele
          target && selected.length === 1 && node.kind !== 'group'
            ? centerOf(rectOf(target))
            : middle,
          node,
          drawing.nodes
        )
    edit(addNode(drawing, { ...node, ...at }))
    if (!target || node.kind === 'group') selectLater([node.id])
  }

  const removeSelected = (): void => {
    const ids = [...selected, ...selection.edges]
    if (ids.length > 0) edit(remove(drawing, ids))
    setSelection({ edges: [] })
  }
  const copy = (): void => {
    if (selected.length > 0) clipboard = pick(drawing, selected)
  }
  const insert = (copied: Drawing | null): void => {
    if (!copied || drawing.nodes.length + copied.nodes.length > MAX_NODES) return
    const next = paste(drawing, copied)
    edit(next.drawing)
    selectLater(next.ids)
    // Colar de novo desloca mais um pouco, em vez de empilhar
    if (copied === clipboard) {
      const again = copied.nodes.map((node) => ({ ...node, x: node.x + 32, y: node.y + 32 }))
      clipboard = { ...copied, nodes: again }
    }
  }
  const duplicate = (): void => insert(selected.length > 0 ? pick(drawing, selected) : null)

  const shortcuts: Record<string, () => void> = {
    c: copy,
    x: () => {
      copy()
      removeSelected()
    },
    v: () => insert(clipboard),
    d: duplicate,
    a: () =>
      select(
        drawing.nodes.map((node) => node.id),
        drawing.edges.map((edge) => edge.id)
      )
  }
  const runShortcut = useRef(shortcuts)
  useEffect(() => {
    runShortcut.current = shortcuts
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
      // Texto marcado na tela continua sendo copiado normalmente
      if (isTyping(event.target) || document.getSelection()?.toString()) return
      const run = runShortcut.current[event.key.toLowerCase()]
      if (!run) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onNodesChange = (changes: NodeChangeset<FlowNode>): void => {
    const next = changes.applyTo(latestShown.current)
    latestShown.current = next
    setShown(next)
    // Fim do arraste, do redimensionamento ou movimento com as setas do teclado
    const moved = new Set([
      ...changes
        .getByType('position')
        .filter((item) => !item.dragging && item.position)
        .map((item) => item.id),
      ...changes
        .getByType('dimensions')
        .filter((item) => item.resizing === false)
        .map((item) => item.id)
    ])
    if (moved.size === 0) return
    const rects = rectsOf(next)
    const same = drawing.nodes.every((node) => {
      const [was, now] = [rectOf(node), rects.get(node.id)]
      const resized =
        node.kind === 'group' && (was.width !== now?.width || was.height !== now.height)
      return now && was.x === now.x && was.y === now.y && !resized
    })
    if (!same) edit(moveTo(drawing, rects, moved), 'mover')
  }

  const link = (from: string, to: string, fromSide?: Side, toSide?: Side): void => {
    const edge: DiagramEdge = { id: newId(), from, to, fromSide, toSide }
    if (initial.type === 'usecase') edge.relation = relationFor(drawing, from, to)
    const next = connect(drawing, edge)
    edit(next)
    if (next !== drawing) select([], [edge.id])
  }

  const organize = (how: Direction | 'sides'): void => {
    edit(how === 'sides' ? arrangeUseCases(drawing) : arrange(drawing, how))
    setTimeout(() => void flow?.fitView({ maxZoom: 1, padding: '36px' }), 50)
  }

  const runExport = async (format: ExportFormat): Promise<void> => {
    if (!flow) return
    try {
      setNotice({ text: await exportDiagram(format, diagram, flow) })
    } catch (problem) {
      setNotice({ text: `Não consegui exportar: ${(problem as Error).message}`, error: true })
    }
  }
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  const removable = selected.length + selection.edges.length > 0
  return (
    <section className="editor">
      <div className="toolbar">
        <button
          className="icon-button"
          aria-label="Voltar para os diagramas"
          title="Voltar para os diagramas"
          onClick={async () => {
            await save()
            onClose()
          }}
        >
          <Icon name="back" size={18} />
        </button>
        <input
          className="diagram-name"
          aria-label="Nome do diagrama"
          maxLength={80}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => !name.trim() && setName(initial.name)}
        />
        <span className="tag">{typeLabel(initial.type)}</span>
        <HistoryButtons {...history} />
        <button
          className="icon-button"
          aria-label="Duplicar seleção"
          title="Duplicar (Ctrl+D)"
          disabled={selected.length === 0}
          onClick={duplicate}
        >
          <Icon name="copy" size={17} />
        </button>
        <button
          className="icon-button"
          aria-label="Excluir seleção"
          title="Excluir (Delete)"
          disabled={!removable}
          onClick={removeSelected}
        >
          <Icon name="trash" size={17} />
        </button>
        <div className="toolbar end">
          {notice && !notice.error && <span className="hint">{notice.text}</span>}
          <select
            aria-label="Organizar"
            value=""
            disabled={drawing.nodes.length < 2}
            onChange={(event) => organize(event.target.value as Direction | 'sides')}
          >
            <option value="">Organizar</option>
            {initial.type === 'usecase' && <option value="sides">Atores dos lados</option>}
            <option value="TB">De cima para baixo</option>
            <option value="LR">Da esquerda para a direita</option>
          </select>
          <select
            aria-label="Exportar"
            value=""
            disabled={drawing.nodes.length === 0}
            onChange={(event) => {
              const format = event.target.value as ExportFormat | CodeTarget
              if (format === 'compose' || format === 'terraform') setCode(format)
              else void runExport(format)
            }}
          >
            <option value="">Exportar</option>
            <option value="png">Imagem PNG</option>
            <option value="svg">Imagem SVG</option>
            <option value="mermaid">Arquivo Mermaid</option>
            <option value="copy-mermaid">Copiar como Mermaid</option>
            {initial.type !== 'usecase' && (
              <optgroup label="Código">
                <option value="compose">Docker Compose</option>
                <option value="terraform">Terraform (AWS)</option>
              </optgroup>
            )}
          </select>
          {onSimulate && (
            <button
              className="button small"
              disabled={drawing.nodes.length < 2}
              onClick={async () => {
                await save()
                onSimulate()
              }}
            >
              Simular carga
            </button>
          )}
        </div>
      </div>
      <ErrorBox>{error ?? (notice?.error && notice.text)}</ErrorBox>
      {code && <CodeDialog diagram={diagram} target={code} onClose={() => setCode(null)} />}
      <div className="editor-area">
        <Palette type={initial.type} onAdd={add} />
        <div
          className="diagram-drop"
          ref={board}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            const item = findItem(event.dataTransfer.getData(DRAG_TYPE))
            const { clientX: x, clientY: y } = event
            if (item && flow) add(item, flow.screenToFlowPosition({ x, y }))
          }}
        >
          <NamingContext
            value={{
              id: naming,
              finish: (id, label) => {
                setNaming(null)
                if (label && drawing.nodes.some((n) => n.id === id && n.label !== label)) {
                  edit(updateNode(drawing, id, { label }))
                }
              }
            }}
          >
            <Board
              nodes={shown}
              edges={drawn.edges.map((edge) => ({
                ...edge,
                selected: selection.edges.includes(edge.id)
              }))}
              onInit={setFlow}
              onNodesChange={onNodesChange}
              onEdgesChange={(changes) => {
                const picked = changes.getByType('select')
                if (picked.length === 0) return
                setSelection((current) => {
                  const next = new Set(current.edges)
                  for (const item of picked) {
                    if (item.selected) next.add(item.id)
                    else next.delete(item.id)
                  }
                  return { edges: [...next] }
                })
              }}
              onConnect={(item) =>
                link(
                  item.source,
                  item.target,
                  item.sourceHandle as Side | undefined,
                  item.targetHandle as Side | undefined
                )
              }
              onReconnect={(old, item) =>
                edit(
                  updateEdge(drawing, old.id, {
                    from: item.source,
                    to: item.target,
                    fromSide: item.sourceHandle as Side,
                    toSide: item.targetHandle as Side
                  })
                )
              }
              onNodeDoubleClick={(_, node) => setNaming(node.id)}
              // O desenho decide o que sai: apagar um grupo solta as peças de dentro
              onBeforeDelete={async () => {
                removeSelected()
                return false
              }}
              deleteKeyCode={['Delete', 'Backspace']}
              snapToGrid
              snapGrid={[4, 4]}
            />
          </NamingContext>
          {drawing.nodes.length === 0 && (
            <p className="board-tip">Clique em uma peça à esquerda ou arraste para cá.</p>
          )}
        </div>
        <Properties
          type={initial.type}
          drawing={drawing}
          nodes={selected}
          edges={selection.edges}
          others={others}
          onNode={(id, change, tag) => edit(updateNode(drawing, id, change), tag)}
          onEdge={(id, change, tag) => edit(updateEdge(drawing, id, change), tag)}
          onAlign={(how: Alignment) => edit(align(drawing, selected, how))}
          onGroup={() => {
            const id = newId()
            const kind = initial.type === 'usecase' ? 'system' : 'layer'
            edit(
              wrap(drawing, selected, {
                id,
                label: kind === 'system' ? 'Sistema' : 'Grupo',
                kind: 'group',
                group: kind,
                x: 0,
                y: 0
              })
            )
            selectLater([id])
          }}
          onSelect={(id) => {
            const isNode = drawing.nodes.some((node) => node.id === id)
            select(isNode ? [id] : [], isNode ? [] : [id])
          }}
        />
      </div>
      <p className="hint">
        Dois cliques trocam o nome. Puxe de qualquer lado de uma peça até outra para ligar. Shift
        escolhe várias. Salva sozinho.
      </p>
    </section>
  )
}

/** Salva pouco depois da última mudança e ao sair da tela. */
function useAutosave(
  projectId: string | null,
  diagram: Diagram,
  initial: Diagram
): { save: () => Promise<void>; error: string | null } {
  const [error, setError] = useState<string | null>(null)
  const saved = useRef(initial)
  const latest = useRef(diagram)
  const save = useCallback(async (): Promise<void> => {
    const current = latest.current
    const { nodes, edges, name } = saved.current
    if (current.nodes === nodes && current.edges === edges && current.name === name) return
    const result = await window.devforge.architecture.saveDiagram(projectId, {
      ...current,
      updatedAt: new Date().toISOString()
    })
    if (result.ok) saved.current = current
    setError(result.ok ? null : `Não consegui salvar: ${result.error}`)
  }, [projectId])
  useEffect(() => {
    latest.current = diagram
    const timer = setTimeout(save, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [diagram, save])
  useEffect(() => () => void save(), [save])
  return { save, error }
}
