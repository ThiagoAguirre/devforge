import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  DEFAULT_PORTS,
  type Connection,
  type ConnectionInput,
  type ConnectionSuggestion,
  type SslMode
} from '@shared/database'
import { DATABASES, type DatabaseId } from '@shared/types'
import { ErrorBox } from '../../../components/ui'
import { useAction } from '../../../lib/remote'

interface ConnectionFormProps {
  projectId: string
  /** Conexão a editar; null cria outra */
  connection: Connection | null
  suggestion: ConnectionSuggestion | null
  onSaved: (connection: Connection) => void
  onRemoved: () => void
  onClose: () => void
}

const BLANK: ConnectionSuggestion = {
  name: '',
  kind: 'postgres',
  host: 'localhost',
  port: DEFAULT_PORTS.postgres,
  user: '',
  password: '',
  database: '',
  ssl: 'off',
  readOnly: true
}

export function ConnectionForm(props: ConnectionFormProps): React.JSX.Element {
  const { projectId, connection, suggestion, onSaved, onRemoved, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const [fields, setFields] = useState(() => connection ?? suggestion ?? BLANK)
  const [password, setPassword] = useState(connection ? '' : (suggestion?.password ?? ''))
  const [version, setVersion] = useState<string | null>(null)
  const action = useAction()

  useEffect(() => dialog.current?.showModal(), [])

  const set = (change: Partial<ConnectionSuggestion>): void => {
    setVersion(null)
    setFields((current) => ({ ...current, ...change }))
  }

  const input = (): ConnectionInput => ({
    id: connection?.id,
    projectId,
    name: fields.name,
    kind: fields.kind,
    host: fields.host,
    port: fields.port,
    user: fields.user,
    database: fields.database,
    ssl: fields.ssl,
    readOnly: fields.kind === 'mongo' || fields.readOnly,
    // Ao editar, campo vazio mantém a senha salva
    password: connection && password === '' ? undefined : password
  })

  const test = async (): Promise<void> => {
    setVersion(null)
    const result = await action.run(window.devforge.database.test(input()))
    if (result) setVersion(result.value)
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const result = await action.run(window.devforge.database.save(input()))
    if (result) onSaved(result.value)
  }

  const remove = async (): Promise<void> => {
    if (!connection || !window.confirm(`Remover a conexão "${connection.name}"?`)) return
    if (await action.run(window.devforge.database.remove(connection.id))) onRemoved()
  }

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose}>
      <form onSubmit={submit}>
        <h2>{connection ? 'Editar conexão' : 'Nova conexão'}</h2>
        {!connection && suggestion && (
          <p className="hint">Preenchi com os dados do Docker Compose deste projeto.</p>
        )}
        <fieldset disabled={action.busy} className="field-pair">
          <label className="field">
            Nome
            <input
              required
              value={fields.name}
              placeholder="Banco de dev"
              onChange={(event) => set({ name: event.target.value })}
            />
          </label>
          <label className="field">
            Banco
            <select
              value={fields.kind}
              onChange={(event) => {
                const kind = event.target.value as DatabaseId
                set({
                  kind,
                  port: DEFAULT_PORTS[kind],
                  readOnly: kind === 'mongo' || fields.readOnly
                })
              }}
            >
              {DATABASES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Servidor
            <input
              required
              value={fields.host}
              spellCheck={false}
              onChange={(event) => set({ host: event.target.value })}
            />
          </label>
          <label className="field">
            Porta
            <input
              required
              type="number"
              min={1}
              max={65535}
              value={fields.port || ''}
              onChange={(event) => set({ port: Number(event.target.value) })}
            />
          </label>
          <label className="field">
            Usuário
            <input
              value={fields.user}
              spellCheck={false}
              onChange={(event) => set({ user: event.target.value })}
            />
          </label>
          <label className="field">
            Senha
            <input
              type="password"
              value={password}
              placeholder={connection?.passwordSaved ? 'Manter a senha salva' : ''}
              onChange={(event) => {
                setVersion(null)
                setPassword(event.target.value)
              }}
            />
          </label>
          <label className="field">
            Nome do banco
            <input
              required={fields.kind !== 'mysql'}
              value={fields.database}
              spellCheck={false}
              onChange={(event) => set({ database: event.target.value })}
            />
          </label>
          <label className="field">
            TLS
            <select
              value={fields.ssl}
              onChange={(event) => set({ ssl: event.target.value as SslMode })}
            >
              <option value="off">Desligado</option>
              <option value="verify">Ligado</option>
              <option value="insecure">Ligado, sem verificar o certificado</option>
            </select>
          </label>
        </fieldset>
        <label className="check">
          <input
            type="checkbox"
            disabled={action.busy || fields.kind === 'mongo'}
            checked={fields.kind === 'mongo' || fields.readOnly}
            onChange={(event) => set({ readOnly: event.target.checked })}
          />
          {fields.kind === 'mongo'
            ? 'MongoDB disponível somente para leitura.'
            : 'Somente leitura · bloqueia alterações no banco.'}
        </label>
        <ErrorBox>{action.error}</ErrorBox>
        {version && (
          <p className="notice" role="status">
            Conectou: {version}
          </p>
        )}
        <div className="row">
          <button className="button primary" disabled={action.busy}>
            Salvar
          </button>
          <button type="button" className="button" disabled={action.busy} onClick={test}>
            Testar conexão
          </button>
          <button type="button" className="button" onClick={() => dialog.current?.close()}>
            Cancelar
          </button>
          {connection && (
            <button type="button" className="text-button end" onClick={remove}>
              Remover
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
