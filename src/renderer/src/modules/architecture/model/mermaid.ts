import type {
  DiagramEdge,
  DiagramNode,
  DiagramType,
  Drawing,
  ElementKind,
  Relation
} from '../../../../../shared/diagram'
import { serviceOf } from '../services'
import { arrange } from './arrange'
import { arrangeUseCases } from './arrange-use-cases'

const escape = (text: string): string =>
  text.replaceAll('#', '#35;').replaceAll('"', '#quot;').replaceAll('\n', ' ')
const unescape = (text: string): string =>
  text
    .replace(/<br\s*\/?>/gi, ' ')
    .replaceAll('#quot;', '"')
    .replace(/#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .trim()

const SHAPES: Partial<Record<ElementKind, [string, string]>> = {
  client: ['([', '])'],
  database: ['[(', ')]'],
  cache: ['[(', ')]'],
  queue: ['[[', ']]'],
  external: ['{{', '}}']
}

export function toMermaid(drawing: Drawing, type: DiagramType): string {
  const { nodes, edges } = drawing
  const ids = new Map(nodes.map((node, i) => [node.id, `n${i}`]))
  const id = (key: string): string => ids.get(key)!
  const lines: string[] = []

  const write = (
    parent: string | undefined,
    indent: string,
    line: (n: DiagramNode) => string
  ): void => {
    for (const node of nodes.filter((item) => item.parent === parent)) {
      if (node.kind !== 'group') {
        lines.push(indent + line(node))
        continue
      }
      const word = type === 'usecase' ? 'systemBoundary' : 'subgraph'
      lines.push(`${indent}${word} ${id(node.id)}["${escape(node.label)}"]`)
      write(node.id, indent + '  ', line)
      lines.push(`${indent}end`)
    }
  }

  if (type === 'usecase') {
    write(undefined, '  ', (node) => {
      const name = `${id(node.id)}("${escape(node.label)}")`
      return node.kind === 'actor' ? `actor ${name}` : name
    })
    const arrows: Record<Relation, string> = {
      association: '--',
      include: '..> : include',
      extend: '..> : extend',
      generalization: '--|>'
    }
    for (const edge of edges) {
      const relation = edge.relation ?? 'association'
      const arrow =
        relation === 'association' && edge.label
          ? `-- "${escape(edge.label)}" --`
          : arrows[relation]
      lines.push(`  ${id(edge.from)} ${arrow} ${id(edge.to)}`)
    }
    return ['usecase', '  direction LR', ...lines].join('\n')
  }

  write(undefined, '  ', (node) => {
    const [open, close] = SHAPES[node.kind] ?? ['[', ']']
    return `${id(node.id)}${open}"${escape(node.label)}"${close}`
  })
  for (const edge of edges) {
    const label = edge.label ? `|"${escape(edge.label)}"|` : ''
    lines.push(`  ${id(edge.from)} ${edge.dashed ? '-.->' : '-->'}${label} ${id(edge.to)}`)
  }
  return ['flowchart TD', ...lines].join('\n')
}

/** Problema no texto Mermaid, com a linha para a pessoa corrigir. */
export class MermaidError extends Error {}

const ID = /^[\p{L}\p{N}_]+(?:[.-](?=[\p{L}\p{N}_])[\p{L}\p{N}_]+)*/u
// As formas mais longas vêm antes, para "[(" não ser lida como "["
const OPENINGS: [string, string, ElementKind][] = [
  ['(((', ')))', 'service'],
  ['([', '])', 'client'],
  ['[(', ')]', 'database'],
  ['[[', ']]', 'queue'],
  ['((', '))', 'service'],
  ['{{', '}}', 'external'],
  ['[/', '/]', 'service'],
  ['[', ']', 'service'],
  ['(', ')', 'service'],
  ['{', '}', 'service'],
  ['>', ']', 'service']
]
const IGNORED = /^(classDef|class|style|linkStyle|click|direction|accTitle|accDescr|title)\b/

interface Reading {
  type: DiagramType
  nodes: Map<string, DiagramNode>
  edges: DiagramEdge[]
}

/** Lê um pedaço de cada vez do começo da linha. */
class Line {
  constructor(public rest: string) {
    this.rest = rest.trim()
  }
  take(pattern: RegExp): RegExpExecArray | null {
    const match = pattern.exec(this.rest)
    if (match) this.rest = this.rest.slice(match[0].length).trimStart()
    return match
  }
  /** Texto entre as marcas, com ou sem aspas. */
  label(open: string, close: string): string | null {
    if (!this.rest.startsWith(open)) return null
    const inner = this.rest.slice(open.length).trimStart()
    if (inner.startsWith('"')) {
      const end = inner.indexOf('"', 1)
      const after = inner.slice(end + 1).trimStart()
      if (end < 0 || !after.startsWith(close)) return null
      this.rest = after.slice(close.length).trimStart()
      return unescape(inner.slice(1, end))
    }
    const end = inner.indexOf(close)
    if (end < 0) return null
    this.rest = inner.slice(end + close.length).trimStart()
    return unescape(inner.slice(0, end))
  }
}

export function fromMermaid(source: string): { type: DiagramType; drawing: Drawing } {
  const lines = source
    .replace(/^\s*```(?:mermaid)?\s*$/gm, '')
    .replace(/^\s*---\n[\s\S]*?\n\s*---\s*$/m, '')
    .split('\n')
  const start = lines.findIndex((line) => line.trim() && !line.trim().startsWith('%%'))
  const header = lines[start]?.trim() ?? ''
  const usecase = /^usecase(-beta)?\b/.test(header)
  const flow = /^(?:flowchart|graph)\b\s*(TB|TD|BT|LR|RL)?/.exec(header)
  if (!usecase && !flow) {
    throw new MermaidError('Comece com “flowchart TD” ou “usecase”. Outros tipos não são aceitos.')
  }

  const reading: Reading = { type: usecase ? 'usecase' : 'software', nodes: new Map(), edges: [] }
  const groups: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const statements = usecase ? [lines[i]] : splitStatements(lines[i])
    for (const text of statements) {
      const line = new Line(text)
      if (!line.rest || line.rest.startsWith('%%') || IGNORED.test(line.rest)) continue
      const fine = readGroup(line, reading, groups) || readChain(line, reading, groups, usecase)
      if (!fine || line.rest) {
        throw new MermaidError(`Não entendi a linha ${i + 1}: “${text.trim().slice(0, 80)}”.`)
      }
    }
  }
  if (groups.length > 0) throw new MermaidError('Falta um “end” para fechar um grupo.')
  if (reading.nodes.size === 0) throw new MermaidError('O texto não tem nenhuma peça.')

  const nodes = [...reading.nodes.values()].map((node) => {
    const service = node.kind === 'group' || usecase ? undefined : serviceOf(node)
    return service ? { ...node, kind: service.kind, service: service.id } : node
  })
  const type = !usecase && nodes.some((node) => node.service) ? 'aws' : reading.type
  const read: Drawing = { nodes, edges: reading.edges }
  if (usecase) return { type, drawing: arrangeUseCases(read) }
  return { type, drawing: arrange(read, /LR|RL/.test(flow?.[1] ?? '') ? 'LR' : 'TB') }
}

/** Ponto e vírgula separa comandos, menos dentro de aspas ou em códigos como #quot; */
function splitStatements(line: string): string[] {
  return line.match(/(?:"[^"]*"|#\w+;|[^;])+/g) ?? []
}

function readGroup(line: Line, { nodes }: Reading, groups: string[]): boolean {
  if (line.take(/^end$/)) return groups.pop() !== undefined
  if (!line.take(/^(?:subgraph|systemBoundary)\s+/)) return false
  const type = line.rest
  const id = line.take(ID)?.[0]
  const label = id && (line.label('[', ']') ?? (line.rest ? null : id))
  // "subgraph Nome com espaço" não tem código, só o nome
  const name = label ?? unescape(type.replace(/^"|"$/g, ''))
  line.rest = ''
  const key = label && id ? id : `grupo-${nodes.size}`
  nodes.set(key, {
    id: key,
    label: name.slice(0, 120),
    kind: 'group',
    group: 'generic',
    parent: groups.at(-1),
    x: 0,
    y: 0
  })
  groups.push(key)
  return true
}

function readNode(line: Line, reading: Reading, groups: string[], usecase: boolean): string | null {
  const actor = usecase && line.take(/^actor\s+/) !== null
  const id = line.take(ID)?.[0]
  if (!id) return null
  let label: string | null = null
  let kind: ElementKind = usecase ? 'usecase' : 'service'
  for (const [open, close, shape] of OPENINGS) {
    label = line.label(open, close)
    if (label === null) continue
    if (!usecase) kind = shape
    break
  }
  line.take(/^:::[\w-]+/)
  const known = reading.nodes.get(id)
  if (actor) kind = 'actor'
  if (!known) {
    reading.nodes.set(id, {
      id,
      label: (label || id).slice(0, 120),
      kind,
      parent: groups.at(-1),
      x: 0,
      y: 0
    })
  } else if (known.kind !== 'group') {
    if (label !== null) known.label = (label || id).slice(0, 120)
    if (actor || (label !== null && !usecase)) known.kind = kind
    known.parent ??= groups.at(-1)
  }
  return id
}

interface Arrow {
  label?: string
  dashed?: boolean
  relation?: Relation
  /** A seta aponta para a esquerda */
  back?: boolean
}

function readArrow(line: Line, usecase: boolean): Arrow | null {
  if (usecase) {
    const uml = line.take(/^\.\.+>\s*:\s*<{0,2}\s*(include|extend)s?\s*>{0,2}/i)
    if (uml) return { relation: uml[1].toLowerCase() as Relation, dashed: true }
    if (line.take(/^--+\|>/)) return { relation: 'generalization' }
    if (line.take(/^<\|--+/)) return { relation: 'generalization', back: true }
    const named = line.take(/^--+\s*(?:"([^"]*)"|([^->"|]+?))\s*--+[>ox]?/)
    if (named) return { relation: 'association', label: unescape(named[1] ?? named[2]) }
    if (line.take(/^<--+(?!>)/)) return { relation: 'association', back: true }
    return line.take(/^[<ox]?--+[>ox]?/) ? { relation: 'association' } : null
  }
  const named =
    line.take(/^<?--\s*(?!-)(?:"([^"]*)"|([^-|>"][^|]*?))\s*--+[>ox]?/) ??
    line.take(/^<?==\s*(?!=)(?:"([^"]*)"|([^=|>"][^|]*?))\s*==+[>ox]?/)
  if (named) return { label: unescape(named[1] ?? named[2]) }
  const dotted = line.take(/^<?-\.\s*(?![-.])(?:"([^"]*)"|([^|"]+?))\s*\.+-[>ox]?/)
  if (dotted) return { label: unescape(dotted[1] ?? dotted[2]), dashed: true }
  const plain = line.take(/^<?(?:-\.+-|--+|==+)[>ox]?/)
  if (!plain) return null
  const label = line.label('|', '|')
  return { dashed: plain[0].includes('.'), ...(label ? { label } : {}) }
}

/** "a & b --> c -->|texto| d" */
function readChain(line: Line, reading: Reading, groups: string[], usecase: boolean): boolean {
  const readSet = (): string[] | null => {
    const set: string[] = []
    do {
      const id = readNode(line, reading, groups, usecase)
      if (!id) return null
      set.push(id)
    } while (line.take(/^&/))
    return set
  }
  let from = readSet()
  while (from && line.rest) {
    const arrow = readArrow(line, usecase)
    const to = arrow && readSet()
    if (!arrow || !to) return false
    const { back, ...style } = arrow
    for (const a of from) {
      for (const b of to) {
        reading.edges.push({
          id: `l${reading.edges.length}`,
          from: back ? b : a,
          to: back ? a : b,
          ...style,
          label: style.label?.slice(0, 120)
        })
      }
    }
    from = to
  }
  return from !== null
}
