import { useEffect, useRef, type RefObject } from 'react'
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  useReactFlow,
  useViewportStore,
  type Edge,
  type NodeProps,
  type ReactFlowProps
} from '@xyflow/react'
import { edgeOptions, type DiagramNode } from '../../lib/flow'
import { kindLabel } from '../../lib/graph'
import { ServiceIcon } from './ServiceIcon'
import { serviceOf } from './services'

const FIT = { maxZoom: 1, padding: '36px' } as const

function Box({ data, selected }: NodeProps<DiagramNode>): React.JSX.Element {
  const service = serviceOf(data)
  const look = service ? 'aws-service' : `kind-${data.kind}`
  return (
    <div className={`box ${look} ${selected ? 'selected' : ''}`}>
      <Handle type="target" position={Position.Top} />
      {service ? (
        <ServiceIcon {...data} size={52} />
      ) : (
        <small>
          <ServiceIcon {...data} size={15} /> {kindLabel(data.kind)}
        </small>
      )}
      <strong>{data.label}</strong>
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

const nodeTypes = { box: Box }

/** Enquadra de novo quando o espaço muda, a menos que a pessoa tenha escolhido outra vista. */
function KeepFramed({ moved }: { moved: RefObject<boolean> }): null {
  const width = useViewportStore((state) => state.width)
  const height = useViewportStore((state) => state.height)
  const { fitView } = useReactFlow()
  useEffect(() => {
    if (width && height && !moved.current) void fitView(FIT)
  }, [width, height, fitView, moved])
  return null
}

/** Sem as propriedades de edição, o desenho é só para olhar. */
export function Diagram(props: ReactFlowProps<DiagramNode, Edge>): React.JSX.Element {
  const moved = useRef(false)
  return (
    <div className="diagram">
      <ReactFlow<DiagramNode, Edge>
        nodeTypes={nodeTypes}
        defaultEdgeOptions={edgeOptions}
        fitView
        fitViewOptions={FIT}
        minZoom={0.2}
        // Sem evento, foi o próprio app que mexeu na vista
        onMoveStart={(event) => {
          if (event) moved.current = true
        }}
        {...props}
      >
        <Background gap={24} />
        <Controls
          showInteractive={false}
          fitViewOptions={FIT}
          onFitView={() => {
            moved.current = false
          }}
        />
        <KeepFramed moved={moved} />
      </ReactFlow>
    </div>
  )
}
