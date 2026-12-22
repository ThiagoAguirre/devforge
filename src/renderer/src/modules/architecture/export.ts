import { getBezierPath, getStraightPath, Position } from '@xyflow/react'
import type { Diagram, Side } from '@shared/diagram'
import {
  edgeText,
  endOf,
  handlePoint,
  isDashed,
  type DiagramFlow,
  type FlowEdge
} from '../../lib/flow'
import { kindLabel } from '../../lib/graph'
import { groupIcon, kindPath, serviceIcon } from './icons'
import { GROUPS } from './model/groups'
import { toMermaid } from './model/mermaid'
import { toSvg, type Connector, type Palette, type Shape } from './model/svg'

/** Limite do Chromium para um lado da imagem, com folga. */
const MAX_PIXELS = 12000

/** O arquivo usa sempre as cores do tema claro, que servem para documentos e impressão. */
function lightColors(): Palette {
  const probe = document.createElement('div')
  probe.dataset.theme = 'light'
  document.body.append(probe)
  const style = getComputedStyle(probe)
  const read = (name: string): string => style.getPropertyValue(name).trim()
  const colors = {
    canvas: read('--panel'),
    panel: read('--panel'),
    text: read('--text'),
    muted: read('--muted'),
    line: read('--line-strong'),
    edge: read('--edge'),
    accent: read('--red-text')
  }
  probe.remove()
  return colors
}

const POSITION: Record<Side, Position> = {
  top: Position.Top,
  right: Position.Right,
  bottom: Position.Bottom,
  left: Position.Left
}

function connectorOf(flow: DiagramFlow, item: FlowEdge): Connector[] {
  const [from, to] = [flow.getInternalNode(item.source), flow.getInternalNode(item.target)]
  const edge = item.data?.edge
  if (!from || !to || !edge) return []
  const [fromSide, toSide] = [item.sourceHandle as Side, item.targetHandle as Side]
  const [a, b] = [handlePoint(from, fromSide), handlePoint(to, toSide)]
  const ends = { sourceX: a.x, sourceY: a.y, targetX: b.x, targetY: b.y }
  const [path, labelX, labelY] = edge.relation
    ? getStraightPath(ends)
    : getBezierPath({
        ...ends,
        sourcePosition: POSITION[fromSide],
        targetPosition: POSITION[toSide]
      })
  const label = edgeText(edge)
  return [{ path, label, labelX, labelY, dashed: isDashed(edge), end: endOf(edge) }]
}

function drawingSvg(flow: DiagramFlow): ReturnType<typeof toSvg> {
  const shapes = flow.getNodes().map((item): Shape => {
    const node = item.data.node
    const { internals, measured } = flow.getInternalNode(item.id)!
    const rect = {
      ...internals.positionAbsolute,
      width: measured.width ?? 0,
      height: measured.height ?? 0
    }
    if (node.kind === 'group') {
      const kind = node.group ?? 'generic'
      return { node, rect, ...GROUPS[kind], icon: groupIcon(kind) }
    }
    if (item.type === 'service') return { node, rect, service: true, icon: serviceIcon(node) }
    return { node, rect, caption: kindLabel(node.kind), glyph: kindPath(node.kind) }
  })
  const context = document.createElement('canvas').getContext('2d')!
  return toSvg(
    shapes,
    flow.getEdges().flatMap((edge) => connectorOf(flow, edge)),
    lightColors(),
    (text, font) => {
      context.font = font
      return context.measureText(text).width
    }
  )
}

async function toPng({ svg, width, height }: ReturnType<typeof toSvg>): Promise<Blob> {
  const image = new Image()
  image.src = 'data:image/svg+xml,' + encodeURIComponent(svg)
  await image.decode()
  const scale = Math.min(2, MAX_PIXELS / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('A imagem ficou grande demais.')
  return blob
}

function download(content: Blob, name: string): void {
  const url = URL.createObjectURL(content)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

/** Só letras sem acento: com outros caracteres, o Electron troca o nome por "download". */
function fileName(name: string): string {
  const plain = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w .()-]+/g, '-')
    .replace(/\s*-\s*-*\s*/g, '-')
    .trim()
  return /\w/.test(plain) ? plain : 'diagrama'
}

export type ExportFormat = 'png' | 'svg' | 'mermaid' | 'copy-mermaid'

/** Devolve o aviso para a pessoa. */
export async function exportDiagram(
  format: ExportFormat,
  diagram: Diagram,
  flow: DiagramFlow
): Promise<string> {
  const name = fileName(diagram.name)
  if (format === 'copy-mermaid') {
    await navigator.clipboard.writeText(toMermaid(diagram, diagram.type))
    return 'Mermaid copiado.'
  }
  if (format === 'mermaid') {
    download(new Blob([toMermaid(diagram, diagram.type)], { type: 'text/plain' }), `${name}.mmd`)
  } else {
    const drawing = drawingSvg(flow)
    download(
      format === 'png' ? await toPng(drawing) : new Blob([drawing.svg], { type: 'image/svg+xml' }),
      `${name}.${format}`
    )
  }
  return 'Arquivo pronto.'
}
