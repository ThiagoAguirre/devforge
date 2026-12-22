import { useMemo, useState } from 'react'
import type { ArchitectureGraph } from '@shared/architecture'
import type { Diagram, DiagramType, Drawing } from '@shared/diagram'
import { DIAGRAM_TEMPLATES, type DiagramTemplate } from '../../content/diagram-templates'
import { Icon, type IconName } from '../../components/Icon'
import { ErrorBox } from '../../components/ui'
import { parseAnswer, promptFor } from './model/ai'
import { fromGraph } from './model/arrange'
import { newId } from './model/edit'
import { fromMermaid } from './model/mermaid'
import { TYPES, typeLabel } from './palette-items'
import { Viewer } from './Viewer'

type Source = 'template' | 'ai' | 'mermaid' | 'project' | 'blank'

const SOURCES: { id: Source; label: string; icon: IconName }[] = [
  { id: 'template', label: 'Modelo', icon: 'overview' },
  { id: 'ai', label: 'Descrever para a IA', icon: 'spark' },
  { id: 'mermaid', label: 'Colar Mermaid', icon: 'code' },
  { id: 'project', label: 'Ler do projeto', icon: 'folder' },
  { id: 'blank', label: 'Em branco', icon: 'plus' }
]

const EXAMPLE: Record<DiagramType, string> = {
  aws: 'Ex. Loja com catálogo, upload de fotos e picos nas promoções.',
  software: 'Ex. Sistema de pedidos com estoque, pagamento e avisos por e-mail.',
  usecase: 'Ex. Biblioteca em que leitores reservam livros e a equipe controla empréstimos.'
}
const drawings = new Map<string, Drawing>()
/** Organiza cada modelo uma vez só; a prévia depende de receber sempre o mesmo desenho. */
function drawingOf({ id, drawing }: DiagramTemplate): Drawing {
  if (!drawings.has(id)) drawings.set(id, drawing())
  return drawings.get(id)!
}
const BLANK: Drawing = { nodes: [], edges: [] }

interface NewDiagramProps {
  /** Tipo e modelo já escolhidos em outra tela */
  initialType: DiagramType
  initialTemplate?: string
  /** Desenho detectado; null fora de um projeto ou quando não há o que mostrar */
  detected: ArchitectureGraph | null
  onCreate: (diagram: Diagram) => void
  onCancel: () => void
}

/** Várias formas de começar, sempre com a prévia antes de criar. */
export function NewDiagram(props: NewDiagramProps): React.JSX.Element {
  const { detected, onCreate, onCancel } = props
  const [type, setType] = useState(props.initialType)
  const [source, setSource] = useState<Source>('template')
  const [templateId, setTemplateId] = useState(props.initialTemplate)
  const [name, setName] = useState('')
  const [mermaid, setMermaid] = useState('')
  const [description, setDescription] = useState('')
  const [suggestion, setSuggestion] = useState<{ type: DiagramType; drawing: Drawing } | null>(null)
  const [request, setRequest] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const templates = DIAGRAM_TEMPLATES.filter((item) => item.type === type)
  const template = templates.find((item) => item.id === templateId) ?? templates[0]
  const parsed = useMemo(() => {
    if (!mermaid.trim()) return null
    try {
      return { ...fromMermaid(mermaid), error: null }
    } catch (problem) {
      return { type: null, drawing: null, error: (problem as Error).message }
    }
  }, [mermaid])
  const fromProject = useMemo(() => detected && fromGraph(detected), [detected])

  const choose = (): { type: DiagramType; drawing: Drawing; name: string } | null => {
    switch (source) {
      case 'template':
        return { type, drawing: drawingOf(template), name: template.name }
      case 'blank':
        return { type, drawing: BLANK, name: typeLabel(type) }
      case 'project':
        return fromProject && { type: 'software', drawing: fromProject, name: 'Projeto atual' }
      case 'mermaid':
        return parsed?.drawing
          ? { type: parsed.type, drawing: parsed.drawing, name: typeLabel(parsed.type) }
          : null
      case 'ai':
        return suggestion?.type === type
          ? { ...suggestion, name: description.trim().split(/[.\n]/)[0].slice(0, 60) }
          : null
    }
  }
  const result = choose()

  const ask = async (): Promise<void> => {
    const id = crypto.randomUUID()
    setRequest(id)
    setError(null)
    setSuggestion(null)
    const answer = await window.devforge.ai.ask(
      { mode: 'architecture', projectId: null, text: promptFor(type, description), history: [] },
      id
    )
    setRequest(null)
    if (!answer.ok) return setError(answer.error)
    try {
      setSuggestion({ type, drawing: parseAnswer(type, answer.value.text) })
    } catch (problem) {
      setError((problem as Error).message)
    }
  }

  const create = (): void => {
    if (!result) return
    onCreate({
      id: newId(),
      name: (name.trim() || result.name).slice(0, 80),
      type: result.type,
      updatedAt: new Date().toISOString(),
      nodes: result.drawing.nodes,
      edges: result.drawing.edges
    })
  }

  const chooseSource = (next: Source): void => {
    if (request) void window.devforge.requests.cancel(request)
    setSource(next)
    setError(null)
  }
  // O texto Mermaid e o projeto já dizem o tipo do diagrama
  const typed = source !== 'mermaid' && source !== 'project'
  return (
    <section className="new-diagram">
      <div className="new-form">
        <div className="toolbar">
          <button
            className="icon-button"
            aria-label="Voltar para os diagramas"
            title="Voltar"
            onClick={onCancel}
          >
            <Icon name="back" size={18} />
          </button>
          <h2>Novo diagrama</h2>
        </div>
        <div className="source-buttons" role="group" aria-label="Como começar">
          {SOURCES.filter((item) => item.id !== 'project' || fromProject).map((item) => (
            <button
              key={item.id}
              aria-pressed={source === item.id}
              onClick={() => chooseSource(item.id)}
            >
              <Icon name={item.icon} size={18} /> {item.label}
            </button>
          ))}
        </div>
        {typed && (
          <label className="field">
            Tipo
            <select
              value={type}
              disabled={request !== null}
              onChange={(event) => setType(event.target.value as DiagramType)}
            >
              {TYPES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {source === 'template' && (
          <ul className="menu" aria-label="Modelos">
            {templates.map((item) => (
              <li key={item.id}>
                <button
                  aria-current={item.id === template.id}
                  onClick={() => setTemplateId(item.id)}
                >
                  <span>
                    <strong>{item.name}</strong>
                    <br />
                    <small>{item.summary}</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {source === 'ai' && (
          <>
            <label className="field">
              O que o sistema faz e quem usa?
              <textarea
                rows={6}
                maxLength={4000}
                placeholder={EXAMPLE[type]}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <div className="toolbar">
              <button
                className="button small accent"
                disabled={request !== null || !description.trim()}
                onClick={() => void ask()}
              >
                {request ? 'Gerando…' : suggestion ? 'Gerar outra vez' : 'Gerar prévia'}
              </button>
              {request && (
                <button
                  className="text-button"
                  onClick={() => void window.devforge.requests.cancel(request)}
                >
                  Cancelar
                </button>
              )}
            </div>
            <p className="hint">
              O Claude Code ou Codex instalado neste computador recebe este texto. Evite dados
              sensíveis.
            </p>
          </>
        )}
        {source === 'mermaid' && (
          <label className="field">
            Texto Mermaid (flowchart ou usecase)
            <textarea
              className="code"
              rows={12}
              spellCheck={false}
              placeholder={'flowchart TD\n  site[Site] --> api[API]\n  api --> banco[(Banco)]'}
              value={mermaid}
              onChange={(event) => setMermaid(event.target.value)}
            />
          </label>
        )}
        <ErrorBox>{error ?? (source === 'mermaid' ? parsed?.error : null)}</ErrorBox>
        <label className="field">
          Nome
          <input
            maxLength={80}
            placeholder={result?.name || 'Nome do diagrama'}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <button className="button primary" disabled={!result} onClick={create}>
          Criar diagrama
        </button>
      </div>
      {result && result.drawing.nodes.length > 0 ? (
        <Viewer
          // Um desenho diferente é enquadrado de novo
          key={[source, type, template.id, result.drawing.nodes.length].join()}
          drawing={result.drawing}
        />
      ) : (
        <div className="diagram blank-preview">
          <p className="hint">
            {request
              ? 'A IA está desenhando. Isso pode levar um minuto.'
              : source === 'blank'
                ? 'Você começa com a área vazia e a paleta ao lado.'
                : 'A prévia aparece aqui.'}
          </p>
        </div>
      )}
    </section>
  )
}
