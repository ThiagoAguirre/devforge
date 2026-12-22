import type { DiagramNode, Side } from '../../../../../shared/diagram'
import { serviceOf } from '../services'

export interface Point {
  x: number
  y: number
}
export interface Size {
  width: number
  height: number
}
export type Rect = Point & Size

/** Folga entre a moldura do grupo e o que está dentro; em cima cabe o título. */
export const GROUP_PADDING = { side: 24, top: 48 }
export const GROUP_SIZE: Size = { width: 340, height: 220 }

export const isAwsService = (node: Pick<DiagramNode, 'label' | 'kind' | 'service'>): boolean =>
  !['group', 'actor', 'usecase'].includes(node.kind) && serviceOf(node) !== undefined

/** Tamanho com o nome em uma linha. Nomes longos crescem para baixo. */
export function sizeOf(node: DiagramNode): Size {
  if (node.kind === 'group') {
    return { width: node.width ?? GROUP_SIZE.width, height: node.height ?? GROUP_SIZE.height }
  }
  if (node.kind === 'actor') return { width: 130, height: 104 }
  if (node.kind === 'usecase') return { width: 190, height: 76 }
  return { width: 170, height: isAwsService(node) ? 92 : 58 }
}

export const rectOf = (node: DiagramNode): Rect => ({ x: node.x, y: node.y, ...sizeOf(node) })

export function boundsOf(rects: Rect[]): Rect {
  const x = Math.min(...rects.map((r) => r.x))
  const y = Math.min(...rects.map((r) => r.y))
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y
  }
}

export const centerOf = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })

const contains = (outer: Rect, p: Point): boolean =>
  p.x >= outer.x && p.x <= outer.x + outer.width && p.y >= outer.y && p.y <= outer.y + outer.height

/** Todos os grupos em volta de uma peça, do mais próximo ao mais distante. */
export function ancestorsOf(nodes: DiagramNode[], id: string): string[] {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const found: string[] = []
  let parent = byId.get(id)?.parent
  while (parent !== undefined && !found.includes(parent)) {
    found.push(parent)
    parent = byId.get(parent)?.parent
  }
  return found
}

/** As peças e tudo que está dentro delas. */
export function withChildren(nodes: DiagramNode[], ids: Iterable<string>): Set<string> {
  const all = new Set(ids)
  for (const id of all) {
    for (const node of nodes) if (node.parent === id) all.add(node.id)
  }
  return all
}

/** Menor grupo que contém o centro da peça. Um grupo nunca entra em si mesmo. */
export function groupAt(nodes: DiagramNode[], node: DiagramNode): string | undefined {
  const own = withChildren(nodes, [node.id])
  const center = centerOf(rectOf(node))
  const area = (item: DiagramNode): number => sizeOf(item).width * sizeOf(item).height
  return nodes
    .filter(
      (item) =>
        item.kind === 'group' &&
        !own.has(item.id) &&
        contains(rectOf(item), center) &&
        (node.kind !== 'group' || area(item) > area(node))
    )
    .sort((a, b) => area(a) - area(b))[0]?.id
}

/** Lados por onde a seta sai e chega quando a pessoa não escolheu. */
export function nearestSides(from: Rect, to: Rect): [Side, Side] {
  const [a, b] = [centerOf(from), centerOf(to)]
  // Compara pela distância entre as bordas, para caixas largas não puxarem para o lado
  const gapX = Math.abs(a.x - b.x) - (from.width + to.width) / 2
  const gapY = Math.abs(a.y - b.y) - (from.height + to.height) / 2
  if (gapY >= gapX) return a.y <= b.y ? ['bottom', 'top'] : ['top', 'bottom']
  return a.x <= b.x ? ['right', 'left'] : ['left', 'right']
}

/** Pais antes dos filhos, e grupos antes das peças do mesmo nível. */
export function byDepth(nodes: DiagramNode[]): DiagramNode[] {
  const depth = new Map(nodes.map((node) => [node.id, ancestorsOf(nodes, node.id).length]))
  const order = (node: DiagramNode): number =>
    depth.get(node.id)! * 2 + (node.kind === 'group' ? 0 : 1)
  return [...nodes].sort((a, b) => order(a) - order(b))
}
