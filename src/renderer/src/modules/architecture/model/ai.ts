import type {
  DiagramEdge,
  DiagramNode,
  DiagramType,
  Drawing,
  Relation,
  UseCaseDetails
} from '../../../../../shared/diagram'
import { NODE_KINDS, type NodeKind } from '../../../../../shared/architecture'
import { parseDesign } from '../capacity'
import { SERVICES } from '../services'
import { arrange, fromGraph } from './arrange'
import { arrangeUseCases } from './arrange-use-cases'

const FORMAT: Record<DiagramType, () => string> = {
  aws: () =>
    [
      'Escolha uma arquitetura AWS para o que foi descrito. Use somente os nomes exatos deste catálogo:',
      JSON.stringify(SERVICES.filter((item) => !item.support).map((item) => item.label)),
      'Formato {"services":["API Gateway","AWS Lambda"],"links":[[0,1],[1,2]]}. Zero é o cliente. Serviços numerados a partir de 1 em ordem. Até 20 serviços. Todos alcançáveis, sem ciclos. Sem Markdown.'
    ].join('\n'),
  software: () =>
    [
      'Desenhe a arquitetura de software do que foi descrito, com até 25 peças e nomes curtos em português.',
      `Tipos de peça: ${NODE_KINDS.map((kind) => `${kind.id} (${kind.label})`).join(', ')}.`,
      'Formato {"nodes":[{"name":"API","kind":"service","group":"Backend"}],"links":[{"from":"Site","to":"API","text":"HTTPS"}]}. "group" e "text" são opcionais. Nomes sem repetir. Sem Markdown.'
    ].join('\n'),
  usecase: () =>
    [
      'Faça o diagrama de casos de uso do que foi descrito, em português. Até 6 atores e 15 casos, cada caso com um verbo no infinitivo.',
      'Relações: association (ator e caso), include e extend (dois casos), generalization (dois atores ou dois casos).',
      'Formato {"system":"Loja","actors":["Cliente"],"cases":[{"name":"Finalizar compra","goal":"","before":"","main":"1. ...\\n2. ...","alternatives":"","rules":""}],"links":[{"from":"Cliente","to":"Finalizar compra","relation":"association"}]}. Nomes sem repetir. Todo ator e todo caso com ligação. Sem Markdown.'
    ].join('\n')
}

export const promptFor = (type: DiagramType, description: string): string =>
  [FORMAT[type](), 'Descrição:', JSON.stringify(description)].join('\n')

const INVALID = 'A IA retornou um desenho inválido. Tente de novo ou detalhe melhor a descrição.'

const text = (value: unknown, max = 120): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''
const list = (value: unknown, max: number): Record<string, unknown>[] => {
  if (!Array.isArray(value) || value.length > max) throw new Error(INVALID)
  return value.map((item) => (typeof item === 'object' && item !== null ? item : { name: item }))
}

export function parseAnswer(type: DiagramType, raw: string): Drawing {
  if (type === 'aws') return fromGraph(parseDesign(raw).graph)
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
  } catch {
    throw new Error(INVALID)
  }
  const drawing = type === 'usecase' ? buildUseCases(data) : software(data)
  if (drawing.nodes.length === 0) throw new Error(INVALID)
  return type === 'usecase' ? arrangeUseCases(drawing) : arrange(drawing)
}

/** As ligações citam nomes. Um nome que não existe invalida a resposta. */
function linksOf(value: unknown, nodes: DiagramNode[]): DiagramEdge[] {
  const ids = new Map(nodes.map((node) => [node.label.toLowerCase(), node.id]))
  return list(value, 80).map((link, i) => {
    const from = ids.get(text(link.from).toLowerCase())
    const to = ids.get(text(link.to).toLowerCase())
    if (!from || !to || from === to) throw new Error(INVALID)
    return { id: `l${i}`, from, to, label: text(link.text) || undefined }
  })
}

function named(
  items: Record<string, unknown>[],
  make: (item: Record<string, unknown>) => Omit<DiagramNode, 'id' | 'label' | 'x' | 'y'>,
  prefix: string
): DiagramNode[] {
  return items.map((item, i) => {
    const label = text(item.name)
    if (!label) throw new Error(INVALID)
    return { id: prefix + i, label, x: 0, y: 0, ...make(item) }
  })
}

function software(data: Record<string, unknown>): Drawing {
  const items = list(data.nodes, 40)
  const groups = [...new Set(items.map((item) => text(item.group)).filter(Boolean))]
  const kinds = new Set<string>(NODE_KINDS.map((kind) => kind.id))
  const nodes = named(
    items,
    (item) => ({
      kind: kinds.has(String(item.kind)) ? (item.kind as NodeKind) : 'service',
      parent: item.group ? 'g' + groups.indexOf(text(item.group)) : undefined
    }),
    'p'
  )
  return {
    nodes: [
      ...named(
        groups.map((name) => ({ name })),
        () => ({ kind: 'group', group: 'layer' }),
        'g'
      ),
      ...nodes
    ],
    edges: linksOf(data.links, nodes)
  }
}

const RELATION = new Set(['association', 'include', 'extend', 'generalization'])

function buildUseCases(data: Record<string, unknown>): Drawing {
  const system = text(data.system) || 'Sistema'
  const actors = named(list(data.actors, 12), () => ({ kind: 'actor' }), 'a')
  const cases = named(
    list(data.cases, 40),
    (item) => {
      const details: UseCaseDetails = {
        goal: text(item.goal, 5000),
        before: text(item.before, 5000),
        main: text(item.main, 5000),
        alternatives: text(item.alternatives, 5000),
        rules: text(item.rules, 5000)
      }
      return { kind: 'usecase', parent: 'sistema', details }
    },
    'c'
  )
  const links = list(data.links, 80)
  return {
    nodes: [
      { id: 'sistema', label: system, kind: 'group', group: 'system', x: 0, y: 0 },
      ...actors,
      ...cases
    ],
    edges: linksOf(data.links, [...actors, ...cases]).map((edge, i) => {
      const relation = String(links[i].relation)
      return {
        ...edge,
        relation: (RELATION.has(relation) ? relation : 'association') as Relation
      }
    })
  }
}
