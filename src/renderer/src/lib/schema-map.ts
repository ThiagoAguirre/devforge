import dagre from '@dagrejs/dagre'
import type { SchemaTable } from '../../../shared/database'

export const TABLE_WIDTH = 230
const HEADER = 34
const LINE = 22
/** Tabelas com muitas colunas mostram as primeiras; as chaves sempre aparecem */
const MAX_COLUMNS = 12

export interface MapColumn {
  name: string
  type: string
  key: 'PK' | 'FK' | 'PK FK' | ''
}

export interface MapTable {
  id: string
  name: string
  columns: MapColumn[]
  hidden: number
  x: number
  y: number
  height: number
}

export interface SchemaMap {
  tables: MapTable[]
  links: { id: string; from: string; to: string; label: string }[]
}

const idOf = (table: { schema: string; name: string }): string => `${table.schema}.${table.name}`

/** Junta às tabelas escolhidas as vizinhas, que explicam as ligações. */
export function withNeighbors(tables: SchemaTable[], chosen: SchemaTable[]): SchemaTable[] {
  const ids = new Set(chosen.map(idOf))
  const targets = new Set(
    chosen.flatMap((table) =>
      table.foreignKeys.map((key) => idOf({ schema: key.schema, name: key.table }))
    )
  )
  return tables.filter(
    (table) =>
      ids.has(idOf(table)) ||
      targets.has(idOf(table)) ||
      table.foreignKeys.some((key) => ids.has(idOf({ schema: key.schema, name: key.table })))
  )
}

export function buildSchemaMap(tables: SchemaTable[]): SchemaMap {
  const ids = new Set(tables.map(idOf))
  const links = tables.flatMap((table) =>
    table.foreignKeys.flatMap((key, i) => {
      const to = idOf({ schema: key.schema, name: key.table })
      if (!ids.has(to)) return []
      return [{ id: `${idOf(table)}#${i}`, from: idOf(table), to, label: key.columns.join(', ') }]
    })
  )
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: 'LR', nodesep: 30, ranksep: 90 })
  graph.setDefaultEdgeLabel(() => ({}))

  const drawn = tables.map((table) => {
    const foreign = new Set(table.foreignKeys.flatMap((key) => key.columns))
    const all = table.columns.map((column): MapColumn => {
      const keys = [column.primaryKey && 'PK', foreign.has(column.name) && 'FK'].filter(Boolean)
      return { name: column.name, type: column.type, key: keys.join(' ') as MapColumn['key'] }
    })
    // Primeiro as chaves, e depois as outras até completar
    const room = Math.max(0, MAX_COLUMNS - all.filter((column) => column.key).length)
    const others = new Set(all.filter((column) => !column.key).slice(0, room))
    const columns = all.filter((column) => column.key || others.has(column))
    const hidden = all.length - columns.length
    const height = HEADER + LINE * (columns.length + (hidden > 0 ? 1 : 0)) + 8
    graph.setNode(idOf(table), { width: TABLE_WIDTH, height })
    return { id: idOf(table), name: table.name, columns, hidden, height }
  })
  for (const link of links) {
    // Uma tabela que aponta para si mesma não muda a posição de ninguém
    if (link.from !== link.to) graph.setEdge(link.from, link.to, {}, link.id)
  }
  dagre.layout(graph)
  return {
    links,
    tables: drawn.map((table) => {
      const { x, y } = graph.node(table.id)
      return { ...table, x: x - TABLE_WIDTH / 2, y: y - table.height / 2 }
    })
  }
}

const word = (text: string): string => text.replace(/[^\p{L}\p{N}_]+/gu, '_') || '_'

/** O mesmo diagrama em Mermaid, para colar em um README. */
export function schemaToMermaid(tables: SchemaTable[]): string {
  const names = new Map(tables.map((table) => [idOf(table), word(table.name)]))
  const lines = ['erDiagram']
  for (const table of tables) {
    const foreign = new Set(table.foreignKeys.flatMap((key) => key.columns))
    lines.push(`  ${names.get(idOf(table))} {`)
    for (const column of table.columns) {
      const keys = [column.primaryKey && 'PK', foreign.has(column.name) && 'FK'].filter(Boolean)
      lines.push(`    ${word(column.type)} ${word(column.name)} ${keys.join(', ')}`.trimEnd())
    }
    lines.push('  }')
  }
  for (const table of tables) {
    for (const key of table.foreignKeys) {
      const target = names.get(idOf({ schema: key.schema, name: key.table }))
      if (target) {
        lines.push(
          `  ${target} ||--o{ ${names.get(idOf(table))} : "${key.columns.join(', ').replaceAll('"', "'")}"`
        )
      }
    }
  }
  return lines.join('\n')
}
