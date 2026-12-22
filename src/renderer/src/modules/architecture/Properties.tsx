import { NODE_KINDS } from '@shared/architecture'
import type {
  Diagram,
  DiagramEdge,
  DiagramNode,
  DiagramType,
  Drawing,
  ElementKind,
  GroupKind,
  Relation,
  UseCaseDetails
} from '@shared/diagram'
import { Icon } from '../../components/Icon'
import { checkUseCases, RELATIONS } from './model/check'
import type { Alignment } from './model/edit'
import { AWS_GROUPS, BASIC_GROUPS, GROUPS } from './model/groups'
import { ServiceIcon } from './ServiceIcon'
import { serviceOf, SERVICE_GROUPS } from './services'

interface PropertiesProps {
  type: DiagramType
  drawing: Drawing
  /** Seleção */
  nodes: string[]
  edges: string[]
  others: Diagram[]
  /** Mudanças seguidas com a mesma marca viram um passo só no desfazer */
  onNode: (id: string, change: Partial<DiagramNode>, tag?: string) => void
  onEdge: (id: string, change: Partial<DiagramEdge>, tag?: string) => void
  onAlign: (how: Alignment) => void
  onGroup: () => void
  onSelect: (id: string) => void
}

/** Propriedades do que está escolhido ou, sem seleção, o resumo do diagrama. */
export function Properties(props: PropertiesProps): React.JSX.Element {
  const { drawing, nodes, edges } = props
  const node = drawing.nodes.find((item) => item.id === nodes[0])
  const edge = drawing.edges.find((item) => item.id === edges[0])
  const total = nodes.length + edges.length
  return (
    <aside className={`properties ${total === 0 ? 'idle' : ''}`} aria-label="Propriedades">
      {total === 0 && <Summary {...props} />}
      {total === 1 && node && <NodeFields key={node.id} {...props} node={node} />}
      {total === 1 && edge && <EdgeFields key={edge.id} {...props} edge={edge} />}
      {total > 1 && <Several {...props} />}
    </aside>
  )
}

function Summary({ type, drawing, onSelect }: PropertiesProps): React.JSX.Element {
  const issues = type === 'usecase' ? checkUseCases(drawing) : []
  const parts = drawing.nodes.filter((node) => node.kind !== 'group').length
  const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
  return (
    <>
      <h3>Diagrama</h3>
      <p className="hint">
        {count(parts, 'peça', 'peças')} · {count(drawing.edges.length, 'ligação', 'ligações')}
      </p>
      {type === 'usecase' && parts > 0 && (
        <>
          <h3>Conferência</h3>
          {issues.length === 0 && <p className="hint">Tudo certo com atores, casos e ligações.</p>}
          <ul className="issues">
            {issues.map((issue) => (
              <li key={issue.id + issue.text}>
                <button onClick={() => onSelect(issue.id)}>{issue.text}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="hint">Escolha uma peça ou ligação para ver as propriedades.</p>
    </>
  )
}

function NodeFields(props: PropertiesProps & { node: DiagramNode }): React.JSX.Element {
  const { node, onNode } = props
  return (
    <>
      <h3>{titleOf(node)}</h3>
      <label className="field">
        Nome
        <input
          value={node.label}
          maxLength={120}
          onChange={(event) =>
            onNode(
              node.id,
              // Guarda o serviço antes de trocar o nome, para o ícone não mudar
              {
                label: event.target.value,
                service: isPart(node) ? serviceOf(node)?.id : undefined
              },
              `nome:${node.id}`
            )
          }
        />
      </label>
      {node.kind === 'group' && <GroupField {...props} />}
      {isPart(node) && <PartField {...props} />}
      {node.kind === 'usecase' && <UseCaseFields {...props} />}
    </>
  )
}

const isPart = (node: DiagramNode): boolean => !['group', 'actor', 'usecase'].includes(node.kind)

function titleOf(node: DiagramNode): string {
  if (node.kind === 'group') return 'Grupo'
  if (node.kind === 'actor') return 'Ator'
  if (node.kind === 'usecase') return 'Caso de uso'
  return serviceOf(node) ? 'Serviço da AWS' : 'Peça'
}

function GroupField({ node, onNode }: PropertiesProps & { node: DiagramNode }): React.JSX.Element {
  return (
    <label className="field">
      Tipo de grupo
      <select
        value={node.group ?? 'generic'}
        onChange={(event) => {
          const group = event.target.value as GroupKind
          // O nome acompanha o tipo enquanto a pessoa não escolheu outro
          const untouched = node.label === GROUPS[node.group ?? 'generic'].label
          onNode(node.id, { group, ...(untouched ? { label: GROUPS[group].label } : {}) })
        }}
      >
        <optgroup label="Gerais">
          {BASIC_GROUPS.map((kind) => (
            <option key={kind} value={kind}>
              {GROUPS[kind].label}
            </option>
          ))}
        </optgroup>
        <optgroup label="AWS">
          {AWS_GROUPS.map((kind) => (
            <option key={kind} value={kind}>
              {GROUPS[kind].label}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  )
}

/** Troca a peça por outra sem perder as ligações. */
function PartField({ node, onNode }: PropertiesProps & { node: DiagramNode }): React.JSX.Element {
  const service = serviceOf(node)
  const usual = service?.label ?? NODE_KINDS.find((kind) => kind.id === node.kind)?.label
  return (
    <label className="field">
      Tipo
      <select
        value={service ? `aws:${service.id}` : node.kind}
        onChange={(event) => {
          const value = event.target.value
          const next = SERVICE_GROUPS.flatMap((group) => group.services).find(
            (item) => `aws:${item.id}` === value
          )
          const kind = NODE_KINDS.find((item) => item.id === value)
          const label = next?.label ?? kind!.label
          onNode(node.id, {
            kind: (next?.kind ?? value) as ElementKind,
            service: next?.id,
            // Um nome como "Lambda da API" traria o ícone de volta
            ...(node.label === usual || (service && !next && !node.service) ? { label } : {})
          })
        }}
      >
        <optgroup label="Peças">
          {NODE_KINDS.map((kind) => (
            <option key={kind.id} value={kind.id}>
              {kind.label}
            </option>
          ))}
        </optgroup>
        {SERVICE_GROUPS.map((group) => (
          <optgroup key={group.title} label={`AWS · ${group.title}`}>
            {group.services.map((item) => (
              <option key={item.id} value={`aws:${item.id}`}>
                {item.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

const DETAILS: { id: keyof UseCaseDetails; label: string; placeholder: string; rows: number }[] = [
  { id: 'goal', label: 'Objetivo', placeholder: 'O que a pessoa consegue no fim', rows: 2 },
  { id: 'before', label: 'Pré-condições', placeholder: 'Ex. Estar com a conta aberta', rows: 2 },
  { id: 'main', label: 'Fluxo principal', placeholder: '1. …\n2. …', rows: 5 },
  { id: 'alternatives', label: 'Alternativas', placeholder: '2a. Se der errado…', rows: 3 },
  { id: 'rules', label: 'Regras de negócio', placeholder: 'Ex. Um cupom por pedido', rows: 3 }
]

function UseCaseFields(props: PropertiesProps & { node: DiagramNode }): React.JSX.Element {
  const { node, others, onNode } = props
  const servedBy = node.servedBy ?? []
  const sources = others
    .filter((diagram) => diagram.type !== 'usecase')
    .map((diagram) => ({ diagram, parts: diagram.nodes.filter(isPart) }))
    .filter(({ parts }) => parts.length > 0)
  const key = (diagram: string, part: string): string => JSON.stringify([diagram, part])
  return (
    <>
      {DETAILS.map(({ id, label, placeholder, rows }) => (
        <label className="field" key={id}>
          {label}
          <textarea
            rows={rows}
            maxLength={5000}
            placeholder={placeholder}
            value={node.details?.[id] ?? ''}
            onChange={(event) =>
              onNode(
                node.id,
                { details: { ...node.details, [id]: event.target.value } },
                `${id}:${node.id}`
              )
            }
          />
        </label>
      ))}
      <div className="field">
        Atendido por
        {servedBy.map((item) => {
          const diagram = others.find((other) => other.id === item.diagram)
          const part = diagram?.nodes.find((other) => other.id === item.node)
          return (
            <span className="served" key={key(item.diagram, item.node)}>
              {part ? <ServiceIcon {...part} size={20} /> : null}
              <span className="grow">{part?.label ?? 'Peça que não existe mais'}</span>
              <button
                className="icon-button"
                aria-label={`Desligar ${part?.label ?? 'peça'}`}
                onClick={() =>
                  onNode(node.id, { servedBy: servedBy.filter((other) => other !== item) })
                }
              >
                <Icon name="close" size={14} />
              </button>
            </span>
          )
        })}
        {sources.length === 0 ? (
          <span className="hint">Crie um diagrama de arquitetura para ligar os serviços aqui.</span>
        ) : (
          <select
            aria-label="Ligar a uma peça da arquitetura"
            value=""
            onChange={(event) => {
              const [diagram, part] = JSON.parse(event.target.value) as [string, string]
              onNode(node.id, { servedBy: [...servedBy, { diagram, node: part }] })
            }}
          >
            <option value="">Ligar a uma peça…</option>
            {sources.map(({ diagram, parts }) => (
              <optgroup key={diagram.id} label={diagram.name}>
                {parts
                  .filter(
                    (part) =>
                      !servedBy.some((item) => item.diagram === diagram.id && item.node === part.id)
                  )
                  .map((part) => (
                    <option key={part.id} value={key(diagram.id, part.id)}>
                      {part.label}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
    </>
  )
}

function EdgeFields(props: PropertiesProps & { edge: DiagramEdge }): React.JSX.Element {
  const { type, drawing, edge, onEdge } = props
  const label = (id: string): string => drawing.nodes.find((node) => node.id === id)?.label ?? ''
  const relation = RELATIONS.find((item) => item.id === edge.relation)
  const fixed = edge.fromSide !== undefined || edge.toSide !== undefined
  return (
    <>
      <h3>Ligação</h3>
      <p className="hint">
        {label(edge.from)} → {label(edge.to)}
      </p>
      {type === 'usecase' && (
        <label className="field">
          Relação
          <select
            value={edge.relation ?? ''}
            onChange={(event) =>
              onEdge(edge.id, { relation: (event.target.value || undefined) as Relation })
            }
          >
            <option value="">Seta simples</option>
            {RELATIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          {relation && <span className="hint">{relation.help}</span>}
        </label>
      )}
      {(!edge.relation || edge.relation === 'association') && (
        <label className="field">
          Texto
          <input
            value={edge.label ?? ''}
            maxLength={120}
            placeholder="Ex. HTTPS"
            onChange={(event) =>
              onEdge(edge.id, { label: event.target.value || undefined }, `texto:${edge.id}`)
            }
          />
        </label>
      )}
      {!edge.relation && (
        <label className="field">
          Traço
          <select
            value={edge.dashed ? 'dashed' : 'solid'}
            onChange={(event) => onEdge(edge.id, { dashed: event.target.value === 'dashed' })}
          >
            <option value="solid">Contínuo</option>
            <option value="dashed">Tracejado</option>
          </select>
        </label>
      )}
      <button
        className="button small"
        onClick={() =>
          onEdge(edge.id, {
            from: edge.to,
            to: edge.from,
            fromSide: edge.toSide,
            toSide: edge.fromSide
          })
        }
      >
        Inverter sentido
      </button>
      {fixed && (
        <button
          className="button small"
          title="A seta passa a sair pelo lado mais próximo"
          onClick={() => onEdge(edge.id, { fromSide: undefined, toSide: undefined })}
        >
          Lados automáticos
        </button>
      )}
    </>
  )
}

const ALIGNMENTS: { id: Alignment; label: string; path: string }[] = [
  { id: 'left', label: 'Alinhar à esquerda', path: 'M4 3v18M8 6h12v4H8zM8 14h7v4H8z' },
  { id: 'center', label: 'Centralizar na horizontal', path: 'M12 3v18M5 6h14v4H5zM8 14h8v4H8z' },
  { id: 'right', label: 'Alinhar à direita', path: 'M20 3v18M4 6h12v4H4zM9 14h7v4H9z' },
  { id: 'top', label: 'Alinhar em cima', path: 'M3 4h18M6 8h4v12H6zM14 8h4v7h-4z' },
  { id: 'middle', label: 'Centralizar na vertical', path: 'M3 12h18M6 5h4v14H6zM14 8h4v8h-4z' },
  { id: 'bottom', label: 'Alinhar embaixo', path: 'M3 20h18M6 4h4v12H6zM14 9h4v7h-4z' },
  { id: 'row', label: 'Mesma distância na horizontal', path: 'M3 4v16M21 4v16M9 8h6v8H9z' },
  { id: 'column', label: 'Mesma distância na vertical', path: 'M4 3h16M4 21h16M8 9h8v6H8z' }
]

function Several({ nodes, edges, onAlign, onGroup }: PropertiesProps): React.JSX.Element {
  return (
    <>
      <h3>{nodes.length + edges.length} itens escolhidos</h3>
      {nodes.length > 1 && (
        <div className="align-buttons" role="group" aria-label="Alinhar">
          {ALIGNMENTS.map(({ id, label, path }) => (
            <button
              key={id}
              className="icon-button"
              aria-label={label}
              title={label}
              disabled={(id === 'row' || id === 'column') && nodes.length < 3}
              onClick={() => onAlign(id)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d={path} />
              </svg>
            </button>
          ))}
        </div>
      )}
      {nodes.length > 0 && (
        <button className="button small" onClick={onGroup}>
          Colocar em um grupo
        </button>
      )}
    </>
  )
}
