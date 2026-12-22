import { ServiceIcon } from './ServiceIcon'
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type NodeProps,
  type ReactFlowProps
} from '@xyflow/react'
import { edgeOptions, type DiagramNode } from '../../lib/flow'
import { kindLabel } from '../../lib/graph'

function Box({ data, selected }: NodeProps<DiagramNode>): React.JSX.Element {
  return (
    <div className={`box kind-${data.kind} ${selected ? 'selected' : ''}`}>
      <Handle type="target" position={Position.Top} />
      <small>
        <ServiceIcon kind={data.kind} label={data.label} size={15} /> {kindLabel(data.kind)}
      </small>
      <strong>{data.label}</strong>
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

const nodeTypes = { box: Box }

/** Sem as propriedades de edição, o desenho é só para olhar. */
export function Diagram(props: ReactFlowProps<DiagramNode, Edge>): React.JSX.Element {
  return (
    <div className="diagram">
      <ReactFlow<DiagramNode, Edge>
        className="dark"
        nodeTypes={nodeTypes}
        defaultEdgeOptions={edgeOptions}
        fitView
        fitViewOptions={{ maxZoom: 1, padding: '36px' }}
        minZoom={0.2}
        {...props}
      >
        <Background color="#3a3a3f" gap={24} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
