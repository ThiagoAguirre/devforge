import { useEffect, useMemo, useRef, type RefObject } from 'react'
import {
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  useReactFlow,
  useViewportStore,
  type ReactFlowProps
} from '@xyflow/react'
import type { Drawing } from '@shared/diagram'
import { toFlow, TRIANGLE, type FlowEdge, type FlowNode } from '../../lib/flow'
import { Actor, Group, Part, Service, UseCase } from './shapes'

const nodeTypes = { part: Part, service: Service, actor: Actor, usecase: UseCase, frame: Group }
const FIT = { maxZoom: 1, padding: '36px' } as const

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

/** Área de desenho comum ao editor e às prévias. */
export function Board(props: ReactFlowProps<FlowNode, FlowEdge>): React.JSX.Element {
  const moved = useRef(false)
  return (
    <div className="diagram">
      <ReactFlow<FlowNode, FlowEdge>
        nodeTypes={nodeTypes}
        connectionMode={ConnectionMode.Loose}
        fitView
        fitViewOptions={FIT}
        minZoom={0.1}
        zoomOnDoubleClick={false}
        // Sem evento, foi o próprio app que mexeu na vista
        onMoveStart={(event) => {
          if (event) moved.current = true
        }}
        {...props}
      >
        <svg className="marker-defs" aria-hidden="true">
          <defs>
            <marker
              id={TRIANGLE}
              viewBox="0 0 12 12"
              refX="11"
              refY="6"
              markerWidth="16"
              markerHeight="16"
              markerUnits="userSpaceOnUse"
              orient="auto-start-reverse"
            >
              <path d="M1 1 11 6 1 11z" />
            </marker>
          </defs>
        </svg>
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

/** Desenho só para olhar. */
export function Viewer({ drawing }: { drawing: Drawing }): React.JSX.Element {
  const flow = useMemo(() => toFlow(drawing), [drawing])
  return (
    <Board
      nodes={flow.nodes}
      edges={flow.edges}
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      deleteKeyCode={null}
    />
  )
}
