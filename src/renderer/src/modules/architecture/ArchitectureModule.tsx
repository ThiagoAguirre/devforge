import { useCallback, useMemo, useState } from 'react'
import '@xyflow/react/dist/style.css'
import type { ArchitectureGraph } from '@shared/architecture'
import type { Diagram, DiagramType } from '@shared/diagram'
import type { Result } from '@shared/types'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { TEMPLATES, type ArchitectureTemplate } from '../../content/templates'
import { useAction, useRemote } from '../../lib/remote'
import { DiagramList } from './DiagramList'
import { Editor } from './Editor'
import { fromGraph } from './model/arrange'
import { newId } from './model/edit'
import { NewDiagram } from './NewDiagram'
import { Simulator } from './Simulator'
import { migrateSimulator } from './storage'
import { Viewer } from './Viewer'
import './studio.css'

type Tab = 'diagrams' | 'simulator' | 'detected' | 'templates'
type View =
  | { tab: Tab; simulate?: string }
  | { tab: 'new'; type: DiagramType; template?: string }
  | { tab: 'edit'; diagram: Diagram }

/** Diagramas de um projeto ou, sem projeto, os da tela inicial. */
export function ArchitectureModule({ projectId }: { projectId: string | null }): React.JSX.Element {
  const api = window.devforge.architecture
  const [view, setView] = useState<View>({ tab: 'diagrams' })
  const action = useAction()
  const { data, error, reload } = useRemote(
    useCallback(async () => {
      await migrateSimulator(projectId)
      return api.diagrams(projectId)
    }, [api, projectId])
  )
  const detected = useRemote(
    useCallback(
      async (): Promise<Result<ArchitectureGraph | null>> =>
        projectId === null ? { ok: true, value: null } : api.detected(projectId),
      [api, projectId]
    )
  )

  const save = async (diagrams: Diagram[]): Promise<boolean> => {
    // O último salvo aparece primeiro na lista
    for (const diagram of [...diagrams].reverse()) {
      if (!(await action.run(api.saveDiagram(projectId, diagram)))) return false
    }
    await reload()
    return true
  }
  const create = async (diagram: Diagram): Promise<void> => {
    if (await save([diagram])) setView({ tab: 'edit', diagram })
  }
  const createDetected = (): void => {
    if (!detected.data) return
    void create({
      id: newId(),
      name: 'Projeto atual',
      type: 'software',
      updatedAt: new Date().toISOString(),
      ...fromGraph(detected.data)
    })
  }

  if (view.tab === 'edit') {
    const { diagram } = view
    return (
      <Editor
        key={diagram.id}
        projectId={projectId}
        initial={diagram}
        others={(data ?? []).filter((item) => item.id !== diagram.id)}
        onClose={() => {
          void reload()
          setView({ tab: 'diagrams' })
        }}
        onSimulate={
          diagram.type === 'usecase'
            ? undefined
            : () => {
                void reload()
                setView({ tab: 'simulator', simulate: diagram.id })
              }
        }
      />
    )
  }
  if (view.tab === 'new') {
    return (
      <>
        <ErrorBox>{action.error}</ErrorBox>
        <NewDiagram
          initialType={view.type}
          initialTemplate={view.template}
          detected={detected.data?.nodes.length ? detected.data : null}
          onCreate={(diagram) => void create(diagram)}
          onCancel={() => setView({ tab: 'diagrams' })}
        />
      </>
    )
  }
  return (
    <>
      <Tabs<Tab>
        label="Arquitetura"
        active={view.tab}
        onSelect={(tab) => setView({ tab })}
        tabs={[
          { id: 'diagrams', label: 'Diagramas' },
          { id: 'simulator', label: 'Simulador de carga' },
          ...(projectId === null ? [] : [{ id: 'detected' as const, label: 'Como está' }]),
          { id: 'templates', label: 'Modelos prontos' }
        ]}
      />
      <ErrorBox>{action.error ?? error}</ErrorBox>
      {!data && !error && view.tab !== 'templates' && <p className="hint">Carregando…</p>}
      {data && view.tab === 'diagrams' && (
        <DiagramList
          diagrams={data}
          onNew={(type = 'aws') => setView({ tab: 'new', type })}
          onOpen={(diagram) => setView({ tab: 'edit', diagram })}
          onDuplicate={(diagram) =>
            void save([
              {
                ...diagram,
                id: newId(),
                name: `${diagram.name.slice(0, 72)} (cópia)`,
                updatedAt: new Date().toISOString()
              }
            ])
          }
          onRemove={async (diagram) => {
            if (!window.confirm(`Excluir o diagrama "${diagram.name}"? Não dá para desfazer.`)) {
              return
            }
            if (await action.run(api.removeDiagram(projectId, diagram.id))) await reload()
          }}
        />
      )}
      {data && view.tab === 'simulator' && (
        <Simulator
          projectId={projectId}
          diagrams={data}
          chosen={view.simulate}
          onOpen={(diagram) => setView({ tab: 'edit', diagram })}
          onCreate={async (diagrams) => {
            await save(diagrams)
          }}
        />
      )}
      {view.tab === 'detected' && <Detected {...detected} onCreate={createDetected} />}
      {view.tab === 'templates' && (
        <Templates
          onUse={({ id }) =>
            setView({
              tab: 'new',
              type: id.startsWith('aws-') || id === 'serverless' ? 'aws' : 'software',
              template: id
            })
          }
        />
      )}
    </>
  )
}

interface DetectedProps {
  data: ArchitectureGraph | null
  error: string | null
  onCreate: () => void
}

function Detected({ data, error, onCreate }: DetectedProps): React.JSX.Element {
  const drawing = useMemo(() => data && fromGraph(data), [data])
  if (error) return <ErrorBox>{error}</ErrorBox>
  if (!drawing) return <p className="hint">Lendo o projeto…</p>
  if (drawing.nodes.length === 0) {
    return (
      <Empty title="Ainda não há o que desenhar">
        O desenho usa os serviços do Docker Compose e as pastas de módulos, como src/modules.
      </Empty>
    )
  }
  return (
    <>
      <Viewer drawing={drawing} />
      <div className="toolbar">
        <p className="hint grow">
          Serviços vêm do Docker Compose. As setas entre módulos vêm dos imports do código e são uma
          aproximação.
        </p>
        <button className="button small" onClick={onCreate}>
          Criar diagrama editável
        </button>
      </div>
    </>
  )
}

function Templates({
  onUse
}: {
  onUse: (template: ArchitectureTemplate) => void
}): React.JSX.Element {
  const [chosen, setChosen] = useState<ArchitectureTemplate>(TEMPLATES[0])
  const drawing = useMemo(() => fromGraph(chosen.graph), [chosen])
  return (
    <div className="split">
      <ul className="menu" aria-label="Modelos">
        {TEMPLATES.map((template) => (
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
        <Viewer key={chosen.id} drawing={drawing} />
        <h3>Quando usar</h3>
        <p>{chosen.useWhen}</p>
        <h3>Quando evitar</h3>
        <p>{chosen.avoidWhen}</p>
        <button className="button small accent" onClick={() => onUse(chosen)}>
          Usar este modelo
        </button>
      </article>
    </div>
  )
}
