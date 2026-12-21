import { matches } from '../../../lib/search'
import { LOCAL } from '@shared/workspace'
import { useCallback, useMemo, useState } from 'react'
import '@xyflow/react/dist/style.css'
import type { ArchitectureGraph } from '@shared/architecture'
import { Empty, ErrorBox, Tabs } from '../../../components/ui'
import { TEMPLATES, type ArchitectureTemplate } from '../../../content/templates'
import { useAction, useRemote } from '../../../lib/remote'
import { toFlow } from '../../../lib/flow'
import { Diagram } from './Diagram'
import { Draft } from './Draft'

type Tab = 'detected' | 'draft' | 'templates'

export function ArchitectureModule({ projectId }: { projectId: string }): React.JSX.Element {
  const [tab, setTab] = useState<Tab>(projectId === LOCAL ? 'draft' : 'detected')
  const action = useAction()

  const useAsDraft = async (graph: ArchitectureGraph): Promise<void> => {
    const api = window.devforge.architecture
    const current = await action.run(api.draft(projectId))
    if (!current) return
    if (
      current.value.nodes.length > 0 &&
      !window.confirm('Isso substitui o rascunho atual. Continuar?')
    ) {
      return
    }
    if (await action.run(api.saveDraft(projectId, graph))) setTab('draft')
  }

  return (
    <>
      <Tabs<Tab>
        label="Arquitetura"
        active={tab}
        onSelect={setTab}
        tabs={[
          ...(projectId === LOCAL ? [] : [{ id: 'detected' as const, label: 'Como está' }]),
          { id: 'draft', label: 'Rascunho' },
          { id: 'templates', label: 'Modelos prontos' }
        ]}
      />
      <ErrorBox>{action.error}</ErrorBox>
      {tab === 'detected' && <Detected projectId={projectId} onUse={useAsDraft} />}
      {tab === 'draft' && <DraftLoader projectId={projectId} />}
      {tab === 'templates' && <Templates onUse={useAsDraft} />}
    </>
  )
}

interface UseGraph {
  onUse: (graph: ArchitectureGraph) => void
}

function Detected({ projectId, onUse }: UseGraph & { projectId: string }): React.JSX.Element {
  const { data, error } = useRemote(
    useCallback(() => window.devforge.architecture.detected(projectId), [projectId])
  )
  const flow = useMemo(() => data && toFlow(data), [data])
  if (error) return <ErrorBox>{error}</ErrorBox>
  if (!data || !flow) return <p className="hint">Lendo o projeto…</p>
  if (data.nodes.length === 0) {
    return (
      <Empty title="Ainda não há o que desenhar">
        O desenho usa os serviços do Docker Compose e as pastas de módulos, como src/modules.
      </Empty>
    )
  }
  return (
    <>
      <Diagram
        defaultNodes={flow.nodes}
        defaultEdges={flow.edges}
        nodesConnectable={false}
        deleteKeyCode={null}
      />
      <div className="toolbar">
        <p className="hint grow">
          Serviços vêm do Docker Compose. As setas entre módulos vêm dos imports do código e são uma
          aproximação.
        </p>
        <button className="button small" onClick={() => onUse(data)}>
          Copiar para o rascunho
        </button>
      </div>
    </>
  )
}

function DraftLoader({ projectId }: { projectId: string }): React.JSX.Element {
  const { data, error } = useRemote(
    useCallback(() => window.devforge.architecture.draft(projectId), [projectId])
  )
  if (error) return <ErrorBox>{error}</ErrorBox>
  return data ? <Draft projectId={projectId} initial={data} /> : <p className="hint">Carregando…</p>
}

function Templates({ onUse }: UseGraph): React.JSX.Element {
  const [filter, setFilter] = useState('')
  const [chosen, setChosen] = useState<ArchitectureTemplate>(TEMPLATES[0])
  const flow = useMemo(() => toFlow(chosen.graph), [chosen])
  return (
    <div className="split">
      <ul className="menu" aria-label="Modelos">
        <li>
          <input
            type="search"
            className="tool-filter"
            aria-label="Filtrar modelos"
            placeholder="Buscar modelo"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </li>
        {!TEMPLATES.some((t) => matches(filter, t.name, t.summary, t.useWhen)) && (
          <li>Nenhum modelo encontrado.</li>
        )}
        {TEMPLATES.filter((t) => matches(filter, t.name, t.summary, t.useWhen)).map((template) => (
          <li key={template.id}>
            <button aria-current={template.id === chosen.id} onClick={() => setChosen(template)}>
              {template.name}
            </button>
          </li>
        ))}
      </ul>
      <article className="reading">
        <h2>{chosen.name}</h2>
        <p>{chosen.summary}</p>
        <Diagram
          key={chosen.id}
          defaultNodes={flow.nodes}
          defaultEdges={flow.edges}
          nodesConnectable={false}
          deleteKeyCode={null}
        />
        <h3>Quando usar</h3>
        <p>{chosen.useWhen}</p>
        <h3>Quando evitar</h3>
        <p>{chosen.avoidWhen}</p>
        <button className="button small accent" onClick={() => onUse(chosen.graph)}>
          Usar no rascunho
        </button>
      </article>
    </div>
  )
}
