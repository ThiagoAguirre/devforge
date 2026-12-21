import { useEffect, useState, type FormEvent } from 'react'
import {
  AGENTS,
  DATABASES,
  STACKS,
  type AgentId,
  type DatabaseId,
  type Project,
  type StackId
} from '@shared/types'
import { Sidebar } from '../components/Sidebar'

interface ChoiceProps<T extends string> {
  legend: string
  name: string
  options: { id: T; label: string; hint?: string }[]
  value: T
  onChange: (value: T) => void
  cards?: boolean
}

function Choice<T extends string>(props: ChoiceProps<T>): React.JSX.Element {
  return (
    <fieldset>
      <legend>{props.legend}</legend>
      <div className={props.cards ? 'cards' : 'chips'}>
        {props.options.map((option) => (
          <label key={option.id} className={props.cards ? 'card-choice' : 'chip'}>
            <input
              type="radio"
              name={props.name}
              checked={option.id === props.value}
              onChange={() => props.onChange(option.id)}
            />
            <span>{option.label}</span>
            {option.hint && <small>{option.hint}</small>}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

interface NewProjectProps {
  onBack: () => void
  onCreated: (project: Project) => void
}

export function NewProject({ onBack, onCreated }: NewProjectProps): React.JSX.Element {
  const [description, setDescription] = useState('')
  const [name, setName] = useState('')
  const [parentPath, setParentPath] = useState('')
  const [stack, setStack] = useState<StackId>('node')
  const [database, setDatabase] = useState<DatabaseId>('postgres')
  const [agent, setAgent] = useState<AgentId>('claude')
  const [installed, setInstalled] = useState<Record<AgentId, boolean> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void window.devforge.projects.defaultParent().then((result) => {
      if (result.ok) setParentPath((current) => current || result.value)
    })
    void window.devforge.ai.installed().then((result) => {
      if (result.ok) setInstalled(result.value)
    })
  }, [])

  const pickParent = async (): Promise<void> => {
    const result = await window.devforge.projects.pickParent()
    if (!result.ok) setError(result.error)
    else if (result.value) setParentPath(result.value)
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    const input = { name, parentPath, description, stack, database, agent }
    const result = await window.devforge.projects.create(input)
    if (result.ok) return onCreated(result.value)
    setError(result.error)
    setSaving(false)
  }

  const labelOf = (list: { id: string; label: string }[], id: string): string =>
    list.find((item) => item.id === id)?.label ?? id
  const databaseLabel = labelOf(DATABASES, database)
  const agentLabel = labelOf(AGENTS, agent)

  return (
    <div className="app">
      <Sidebar label="Navegação" items={[]} onLogo={onBack} />
      <main className="new-project">
        <form onSubmit={submit}>
          <h1>O que vamos construir?</h1>
          <label className="field">
            Descreva o projeto
            <textarea
              rows={3}
              required
              autoFocus
              value={description}
              placeholder="Ex.: API de uma loja com pedidos, pagamentos e estoque"
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <div className="field-pair">
            <label className="field">
              Nome da pasta
              <input
                required
                value={name}
                placeholder="loja-api"
                spellCheck={false}
                onChange={(event) => setName(event.target.value.replace(/\s/g, '-'))}
              />
            </label>
            <div className="field">
              Salvar em
              <button type="button" className="picker" title={parentPath} onClick={pickParent}>
                <span>{parentPath || 'Escolher pasta'}</span>
              </button>
            </div>
          </div>
          <Choice legend="Stack" name="stack" options={STACKS} value={stack} onChange={setStack} />
          <Choice
            legend="Banco"
            name="database"
            options={DATABASES}
            value={database}
            onChange={setDatabase}
          />
          <Choice
            cards
            legend="Buildar com"
            name="agent"
            options={AGENTS.map((item) => ({
              ...item,
              hint: installed && !installed[item.id] ? 'Não encontrado' : 'Agente no terminal'
            }))}
            value={agent}
            onChange={setAgent}
          />
          {installed && !installed[agent] && (
            <p className="hint">
              Não encontrei o {agentLabel} neste computador. Dá para criar o projeto mesmo assim e
              instalar depois.
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="button primary" disabled={saving}>
            {saving ? 'Criando…' : 'Criar e abrir terminal'}
          </button>
        </form>

        <section className="panel preview" aria-label="O que será criado">
          <div className="panel-title">
            <span className="dot red" />
            {name || 'seu-projeto'}
          </div>
          <div className="preview-body">
            <p>Ao criar, a pasta já vem com:</p>
            <dl>
              <dt>DEVFORGE.md</dt>
              <dd>sua descrição e as decisões, para o agente seguir</dd>
              <dt>docker-compose.yml</dt>
              <dd>{databaseLabel} pronto para subir</dd>
              <dt>.env.dev · .env.staging · .env.production</dt>
              <dd>um arquivo por ambiente, fora do Git</dd>
            </dl>
            <p>
              Depois o terminal abre com o {agentLabel}, que lê o DEVFORGE.md, propõe os módulos em{' '}
              {labelOf(STACKS, stack)} e espera sua aprovação.
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
