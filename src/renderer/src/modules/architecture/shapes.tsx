import { useContext, useState } from 'react'
import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import type { DiagramNode, Side } from '@shared/diagram'
import type { FlowNode } from '../../lib/flow'
import { kindLabel } from '../../lib/graph'
import { groupIcon } from './icons'
import { GROUPS } from './model/groups'
import { NamingContext, type Naming } from './naming'
import { ServiceIcon } from './ServiceIcon'

const SIDES: [Side, Position][] = [
  ['top', Position.Top],
  ['right', Position.Right],
  ['bottom', Position.Bottom],
  ['left', Position.Left]
]
const Handles = (): React.JSX.Element => (
  <>
    {SIDES.map(([side, position]) => (
      <Handle key={side} id={side} type="source" position={position} />
    ))}
  </>
)

function Name({ node }: { node: DiagramNode }): React.JSX.Element {
  const naming = useContext(NamingContext)
  return naming.id === node.id ? (
    <NameInput node={node} finish={naming.finish} />
  ) : (
    <strong>{node.label}</strong>
  )
}

function NameInput({
  node,
  finish
}: {
  node: DiagramNode
  finish: Naming['finish']
}): React.JSX.Element {
  const [text, setText] = useState(node.label)
  return (
    <input
      className="name-input nodrag nopan"
      aria-label="Nome"
      autoFocus
      maxLength={120}
      value={text}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => finish(node.id, text.trim() || null)}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') finish(node.id, null)
      }}
    />
  )
}

const chosen = (selected: boolean | undefined): string => (selected ? 'selected' : '')

export function Part({ data: { node }, selected }: NodeProps<FlowNode>): React.JSX.Element {
  return (
    <div className={`box kind-${node.kind} ${chosen(selected)}`}>
      <Handles />
      <small>
        <ServiceIcon {...node} size={15} /> {kindLabel(node.kind)}
      </small>
      <Name node={node} />
    </div>
  )
}

export function Service({ data: { node }, selected }: NodeProps<FlowNode>): React.JSX.Element {
  return (
    <div className={`box aws-service ${chosen(selected)}`}>
      <Handles />
      <ServiceIcon {...node} size={52} />
      <Name node={node} />
    </div>
  )
}

export function Actor({ data: { node }, selected }: NodeProps<FlowNode>): React.JSX.Element {
  return (
    <div className={`box actor ${chosen(selected)}`}>
      <Handles />
      <svg width="40" height="68" viewBox="0 0 40 68" aria-hidden="true">
        <circle cx="20" cy="12" r="10" />
        <path d="M20 22v22M4 30h32M7 62l13-18 13 18" />
      </svg>
      <Name node={node} />
    </div>
  )
}

export function UseCase({ data: { node }, selected }: NodeProps<FlowNode>): React.JSX.Element {
  return (
    <div className={`box use-case ${chosen(selected)}`}>
      <Handles />
      <Name node={node} />
    </div>
  )
}

export function Group({
  data: { node },
  selected,
  draggable
}: NodeProps<FlowNode>): React.JSX.Element {
  const kind = node.group ?? 'generic'
  const { color, dashed } = GROUPS[kind]
  const icon = groupIcon(kind)
  return (
    <div
      className={`group-box ${dashed ? 'dashed' : ''} ${chosen(selected)}`}
      style={color ? ({ '--group': color } as React.CSSProperties) : undefined}
    >
      <NodeResizer isVisible={!!selected && draggable} minWidth={120} minHeight={80} />
      <Handles />
      <header>
        {icon && <img src={icon} alt="" width={28} height={28} draggable={false} />}
        <Name node={node} />
      </header>
    </div>
  )
}
