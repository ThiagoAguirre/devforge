import type { DiagramNode } from '../../../../../shared/diagram'
import { boundsOf, type Rect } from './geometry'

/** O que já está medido na tela; o arquivo repete exatamente o que a pessoa vê. */
export interface Shape {
  node: DiagramNode
  rect: Rect
  /** Texto pequeno acima do nome */
  caption?: string
  /** Ícone como endereço "data:" */
  icon?: string
  /** Traço do ícone genérico, em 24x24 */
  glyph?: string
  color?: string
  dashed?: boolean
  service?: boolean
}
export interface Connector {
  path: string
  label?: string
  labelX: number
  labelY: number
  dashed: boolean
  /** Ponta da seta */
  end: 'arrow' | 'open' | 'triangle' | 'none'
}
export interface Palette {
  canvas: string
  panel: string
  text: string
  muted: string
  line: string
  edge: string
  accent: string
}

export const FONT = "'Segoe UI', system-ui, Arial, sans-serif"
const MARGIN = 32

const safe = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    // Caracteres de controle deixariam o arquivo inválido
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')

/** Quebra o texto na largura, cortando no meio só as palavras que não cabem sozinhas. */
export function wrapText(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word
    if (measure(joined) <= width) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const letter of word) {
      if (line && measure(line + letter) > width) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  return line || lines.length === 0 ? [...lines, line] : lines
}

export function toSvg(
  shapes: Shape[],
  connectors: Connector[],
  colors: Palette,
  measure: (text: string, font: string) => number
): { svg: string; width: number; height: number } {
  const labels = connectors
    .filter((item) => item.label)
    .map((item) => {
      const width = measure(item.label!, `12px ${FONT}`) + 12
      return { x: item.labelX - width / 2, y: item.labelY - 10, width, height: 20 }
    })
  const area = boundsOf([...shapes.map((shape) => shape.rect), ...labels])
  const box = {
    x: Math.floor(area.x - MARGIN),
    y: Math.floor(area.y - MARGIN),
    width: Math.ceil(area.width + MARGIN * 2),
    height: Math.ceil(area.height + MARGIN * 2)
  }

  const text = (
    content: string,
    { x, y, width }: { x: number; y: number; width: number },
    { size = 13, weight = 600, color = colors.text, middle = false } = {}
  ): string => {
    const lines = wrapText(content, width, (part) => measure(part, `${weight} ${size}px ${FONT}`))
    const anchor = middle ? ' text-anchor="middle"' : ''
    const spans = lines
      .map((line, i) => `<tspan x="${x}" y="${y + i * size * 1.3}">${safe(line)}</tspan>`)
      .join('')
    return `<text font-size="${size}" font-weight="${weight}" fill="${color}"${anchor}>${spans}</text>`
  }
  const image = (href: string, x: number, y: number, size: number): string =>
    `<image href="${safe(href)}" x="${x}" y="${y}" width="${size}" height="${size}"/>`

  const group = ({ node, rect: r, icon, color = colors.edge, dashed }: Shape): string =>
    `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="4" fill="${color}" fill-opacity="0.05" stroke="${color}" stroke-width="1.5"${dashed ? ' stroke-dasharray="6 4"' : ''}/>` +
    (icon ? image(icon, r.x, r.y, 28) : '') +
    text(node.label, {
      x: r.x + (icon ? 36 : 12),
      y: r.y + 19,
      width: r.width - (icon ? 44 : 24)
    })

  const part = ({ node, rect: r, caption, icon, glyph, service }: Shape): string => {
    const center = r.x + r.width / 2
    if (service && icon) {
      return (
        image(icon, center - 26, r.y + 9, 52) +
        text(node.label, { x: center, y: r.y + 80, width: r.width - 14 }, { middle: true })
      )
    }
    if (node.kind === 'actor') {
      return (
        `<path d="M${center} ${r.y + 32}v22M${center - 16} ${r.y + 40}h32M${center - 13} ${r.y + 72}l13-18 13 18" fill="none" stroke="${colors.text}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
        `<circle cx="${center}" cy="${r.y + 22}" r="10" fill="${colors.panel}" stroke="${colors.text}" stroke-width="2"/>` +
        text(node.label, { x: center, y: r.y + 92, width: r.width - 14 }, { middle: true })
      )
    }
    if (node.kind === 'usecase') {
      const lines = wrapText(node.label, r.width - 48, (t) => measure(t, `600 13px ${FONT}`)).length
      return (
        `<ellipse cx="${center}" cy="${r.y + r.height / 2}" rx="${r.width / 2}" ry="${r.height / 2}" fill="${colors.panel}" stroke="${colors.accent}" stroke-width="1.5"/>` +
        text(
          node.label,
          { x: center, y: r.y + r.height / 2 + 5 - (lines - 1) * 8.45, width: r.width - 48 },
          { middle: true }
        )
      )
    }
    const dash = node.kind === 'external' || node.kind === 'client' ? ' stroke-dasharray="5 4"' : ''
    return (
      `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="${node.kind === 'database' ? 24 : 10}" fill="${colors.panel}" stroke="${node.kind === 'queue' ? colors.accent : colors.line}"${dash}/>` +
      (glyph
        ? `<g transform="translate(${r.x + 14} ${r.y + 11}) scale(0.625)"><path d="${glyph}" fill="none" stroke="${colors.accent}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>`
        : '') +
      text(
        caption ?? '',
        { x: r.x + 34, y: r.y + 22, width: r.width - 40 },
        { size: 11, weight: 400, color: colors.muted }
      ) +
      text(node.label, { x: r.x + 14, y: r.y + 41, width: r.width - 28 })
    )
  }

  const ends = {
    arrow: ' marker-end="url(#seta)"',
    open: ' marker-end="url(#aberta)"',
    triangle: ' marker-end="url(#triangulo)"',
    none: ''
  }
  const body = [
    ...shapes.filter((shape) => shape.node.kind === 'group').map(group),
    ...connectors.map(
      (item) =>
        `<path d="${item.path}" fill="none" stroke="${colors.edge}" stroke-width="1.5"${item.dashed ? ' stroke-dasharray="6 5"' : ''}${ends[item.end]}/>`
    ),
    ...shapes.filter((shape) => shape.node.kind !== 'group').map(part),
    ...connectors
      .filter((item) => item.label)
      .map(
        (item, i) =>
          `<rect x="${labels[i].x}" y="${labels[i].y}" width="${labels[i].width}" height="20" rx="4" fill="${colors.canvas}"/>` +
          `<text x="${item.labelX}" y="${item.labelY + 4}" font-size="12" text-anchor="middle" fill="${colors.text}">${safe(item.label!)}</text>`
      )
  ]
  const marker = (id: string, size: number, shape: string): string =>
    `<marker id="${id}" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="${size}" markerHeight="${size}" markerUnits="userSpaceOnUse" orient="auto-start-reverse">${shape}</marker>`
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${box.width}" height="${box.height}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" font-family="${safe(FONT)}">`,
    '<defs>',
    marker('seta', 12, `<path d="M1 1 11 6 1 11z" fill="${colors.edge}"/>`),
    marker(
      'aberta',
      13,
      `<path d="M1 1 11 6 1 11" fill="none" stroke="${colors.edge}" stroke-width="1.5"/>`
    ),
    marker(
      'triangulo',
      16,
      `<path d="M1 1 11 6 1 11z" fill="${colors.canvas}" stroke="${colors.edge}"/>`
    ),
    '</defs>',
    `<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="${colors.canvas}"/>`,
    ...body,
    '</svg>'
  ].join('\n')
  return { svg, width: box.width, height: box.height }
}
