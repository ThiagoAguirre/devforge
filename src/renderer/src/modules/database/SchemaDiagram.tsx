import { useMemo, useState } from 'react'
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { SchemaTable } from '@shared/database'
import { Empty } from '../../components/ui'
import {
  buildSchemaMap,
  schemaToMermaid,
  TABLE_WIDTH,
  withNeighbors,
  type MapTable
} from '../../lib/schema-map'
import { matches } from '../../lib/search'

/** Acima disso o desenho inteiro fica ilegível e lento */
const MAX_TABLES = 80

type TableNode = Node<{ table: MapTable }, 'dbtable'>

function TableBox({ data }: NodeProps<TableNode>): React.JSX.Element {
  const { name, columns, hidden } = data.table
  return (
    <div className="db-table">
      <Handle type="target" position={Position.Right} isConnectable={false} />
      <strong title={name}>{name}</strong>
      {columns.map((column) => (
        <div key={column.name}>
          <span title={column.name}>{column.name}</span>
          <small title={column.type}>{column.key || column.type}</small>
        </div>
      ))}
      {hidden > 0 && <em>e mais {hidden}</em>}
      <Handle type="source" position={Position.Left} isConnectable={false} />
    </div>
  )
}

const nodeTypes = { dbtable: TableBox }

/** Tabelas e chaves estrangeiras, desenhadas a partir do banco. Só leitura. */
export function SchemaDiagram({ tables }: { tables: SchemaTable[] }): React.JSX.Element {
  const [search, setSearch] = useState('')
  const [copied, setCopied] = useState(false)
  const real = useMemo(() => tables.filter((table) => table.type === 'table'), [tables])
  const found = useMemo(() => {
    const term = search.trim()
    if (!term) return real
    return withNeighbors(
      real,
      real.filter((table) => matches(term, table.name))
    )
  }, [real, search])
  const shown = found.slice(0, MAX_TABLES)
  const map = useMemo(() => buildSchemaMap(found.slice(0, MAX_TABLES)), [found])
  // Espelhado: a tabela apontada fica à esquerda, e a ligação chega pela direita dela
  const nodes = map.tables.map((table): TableNode => ({
    id: table.id,
    type: 'dbtable',
    position: { x: -table.x, y: table.y },
    width: TABLE_WIDTH,
    height: table.height,
    data: { table }
  }))
  const edges = map.links.map((link): Edge => ({
    id: link.id,
    source: link.from,
    target: link.to,
    label: link.label,
    type: 'smoothstep',
    markerEnd: { type: MarkerType.ArrowClosed }
  }))

  if (real.length === 0) return <Empty title="Este banco ainda não tem tabelas" />
  return (
    <div className="db-map">
      <div className="toolbar">
        <input
          type="search"
          aria-label="Filtrar tabelas do diagrama"
          placeholder="Mostrar só uma tabela e as ligadas a ela"
          className="grow"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button
          className="button small"
          onClick={() => {
            void navigator.clipboard.writeText(schemaToMermaid(shown))
            setCopied(true)
          }}
        >
          Copiar como Mermaid
        </button>
        <span className="hint" role="status">
          {copied && 'Copiado. '}
          {shown.length} de {real.length} tabelas · {map.links.length} ligações
        </span>
      </div>
      {found.length > MAX_TABLES && (
        <p className="hint">
          Mostrando as primeiras {MAX_TABLES}. Use o filtro para ver as outras.
        </p>
      )}
      <div className="diagram">
        <ReactFlow
          key={shown.map((table) => table.name).join()}
          defaultNodes={nodes}
          defaultEdges={edges}
          nodeTypes={nodeTypes}
          nodesConnectable={false}
          deleteKeyCode={null}
          minZoom={0.1}
          fitView
        >
          <Background />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  )
}
