import type { DiagramEdge, DiagramNode, Drawing } from '../../../../../shared/diagram'
import {
  boundsOf,
  GROUP_PADDING,
  groupAt,
  rectOf,
  sizeOf,
  withChildren,
  type Point,
  type Rect
} from './geometry'

export const MAX_NODES = 300
export const newId = (): string => crypto.randomUUID()

// Funções puras: recebem o desenho e devolvem outro, para desfazer e testar com facilidade.

export function addNode(drawing: Drawing, node: DiagramNode): Drawing {
  const parent = groupAt([...drawing.nodes, node], node)
  return { ...drawing, nodes: [...drawing.nodes, { ...node, parent }] }
}

export const updateNode = (d: Drawing, id: string, change: Partial<DiagramNode>): Drawing => ({
  ...d,
  nodes: d.nodes.map((node) => (node.id === id ? { ...node, ...change } : node))
})

export const updateEdge = (d: Drawing, id: string, change: Partial<DiagramEdge>): Drawing => ({
  ...d,
  edges: d.edges.map((edge) => (edge.id === id ? { ...edge, ...change } : edge))
})

/** Apagar um grupo solta o que estava dentro, em vez de apagar junto. */
export function remove(drawing: Drawing, ids: Iterable<string>): Drawing {
  const gone = new Set(ids)
  const parentOf = new Map(drawing.nodes.map((node) => [node.id, node.parent]))
  const heir = (parent: string | undefined): string | undefined => {
    while (parent !== undefined && gone.has(parent)) parent = parentOf.get(parent)
    return parent
  }
  return {
    nodes: drawing.nodes
      .filter((node) => !gone.has(node.id))
      .map((node) => ({ ...node, parent: heir(node.parent) })),
    edges: drawing.edges.filter(
      (edge) => !gone.has(edge.id) && !gone.has(edge.from) && !gone.has(edge.to)
    )
  }
}

export function connect(drawing: Drawing, edge: DiagramEdge): Drawing {
  const { from, to } = edge
  const ids = new Set(drawing.nodes.map((node) => node.id))
  const repeated = drawing.edges.some((item) => item.from === from && item.to === to)
  if (from === to || repeated || !ids.has(from) || !ids.has(to)) return drawing
  return { ...drawing, edges: [...drawing.edges, edge] }
}

/** Posições novas depois de arrastar ou redimensionar. As peças movidas entram no grupo onde caíram. */
export function moveTo(drawing: Drawing, rects: Map<string, Rect>, moved: Set<string>): Drawing {
  const nodes = drawing.nodes.map((node) => {
    const rect = rects.get(node.id)
    if (!rect) return node
    const { x, y, width, height } = rect
    return node.kind === 'group' ? { ...node, x, y, width, height } : { ...node, x, y }
  })
  return {
    ...drawing,
    nodes: nodes.map((node) => {
      // Quem foi junto com o grupo continua nele
      if (!moved.has(node.id) || (node.parent && moved.has(node.parent))) return node
      return { ...node, parent: groupAt(nodes, node) }
    })
  }
}

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'row' | 'column'

export function align(drawing: Drawing, ids: string[], how: Alignment): Drawing {
  const chosen = drawing.nodes.filter((node) => ids.includes(node.id))
  const area = boundsOf(chosen.map(rectOf))
  const target = new Map<string, Point>()
  if (how === 'row' || how === 'column') {
    // Mesma distância entre as peças, sem mexer na primeira nem na última
    const [axis, length] = how === 'row' ? (['x', 'width'] as const) : (['y', 'height'] as const)
    const sorted = [...chosen].sort((a, b) => a[axis] - b[axis])
    const used = sorted.reduce((sum, node) => sum + sizeOf(node)[length], 0)
    const gap = (area[length] - used) / Math.max(1, sorted.length - 1)
    let at = area[axis]
    for (const node of sorted) {
      target.set(node.id, { x: node.x, y: node.y, [axis]: Math.round(at) })
      at += sizeOf(node)[length] + gap
    }
  } else {
    for (const node of chosen) {
      const { width, height } = sizeOf(node)
      const x = {
        left: area.x,
        center: area.x + (area.width - width) / 2,
        right: area.x + area.width - width
      }
      const y = {
        top: area.y,
        middle: area.y + (area.height - height) / 2,
        bottom: area.y + area.height - height
      }
      target.set(node.id, {
        x: Math.round(how in x ? x[how as keyof typeof x] : node.x),
        y: Math.round(how in y ? y[how as keyof typeof y] : node.y)
      })
    }
  }
  return shift(drawing, target)
}

/** Move cada peça para o lugar dado, levando junto o que está dentro dela. */
function shift(drawing: Drawing, target: Map<string, Point>): Drawing {
  const delta = new Map<string, Point>()
  for (const [id, point] of target) {
    const node = drawing.nodes.find((item) => item.id === id)!
    for (const inner of withChildren(drawing.nodes, [id])) {
      if (inner === id || !target.has(inner)) {
        delta.set(inner, { x: point.x - node.x, y: point.y - node.y })
      }
    }
  }
  return {
    ...drawing,
    nodes: drawing.nodes.map((node) => {
      const by = delta.get(node.id)
      return by ? { ...node, x: node.x + by.x, y: node.y + by.y } : node
    })
  }
}

/** Coloca as peças escolhidas dentro de um grupo novo, do tamanho delas. */
export function wrap(drawing: Drawing, ids: string[], group: DiagramNode): Drawing {
  const chosen = drawing.nodes.filter((node) => ids.includes(node.id))
  // Uma peça que já vai dentro de outro grupo escolhido não muda de grupo
  const outer = chosen.filter((node) => !node.parent || !ids.includes(node.parent))
  if (outer.length === 0) return drawing
  const area = boundsOf(outer.map(rectOf))
  const parents = new Set(outer.map((node) => node.parent))
  const box: DiagramNode = {
    ...group,
    parent: parents.size === 1 ? outer[0].parent : undefined,
    x: area.x - GROUP_PADDING.side,
    y: area.y - GROUP_PADDING.top,
    width: area.width + GROUP_PADDING.side * 2,
    height: area.height + GROUP_PADDING.top + GROUP_PADDING.side
  }
  const inside = new Set(outer.map((node) => node.id))
  return {
    ...drawing,
    nodes: [
      ...drawing.nodes.map((node) => (inside.has(node.id) ? { ...node, parent: box.id } : node)),
      box
    ]
  }
}

/** Parte do desenho para copiar: as peças, o que está dentro delas e as ligações entre elas. */
export function pick(drawing: Drawing, ids: Iterable<string>): Drawing {
  const all = withChildren(drawing.nodes, ids)
  return {
    nodes: drawing.nodes.filter((node) => all.has(node.id)),
    edges: drawing.edges.filter((edge) => all.has(edge.from) && all.has(edge.to))
  }
}

/** Cola com códigos novos, um pouco deslocado. Devolve também o que ficou selecionado. */
export function paste(
  drawing: Drawing,
  copied: Drawing,
  offset = 32,
  id: () => string = newId
): { drawing: Drawing; ids: string[] } {
  const names = new Map(copied.nodes.map((node) => [node.id, id()]))
  const nodes = copied.nodes.map((node) => ({
    ...node,
    id: names.get(node.id)!,
    // Fora do grupo de origem, a peça entra no grupo que estiver no lugar dela
    parent: node.parent && names.get(node.parent),
    x: node.x + offset,
    y: node.y + offset
  }))
  const all = [...drawing.nodes, ...nodes]
  return {
    drawing: {
      nodes: [
        ...drawing.nodes,
        ...nodes.map((node) => (node.parent ? node : { ...node, parent: groupAt(all, node) }))
      ],
      edges: [
        ...drawing.edges,
        ...copied.edges.map((edge) => ({
          ...edge,
          id: id(),
          from: names.get(edge.from)!,
          to: names.get(edge.to)!
        }))
      ]
    },
    ids: nodes.map((node) => node.id)
  }
}
