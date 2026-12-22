import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AwsSettings } from '@shared/aws'
import {
  CONNECTION_KINDS,
  isDatabase,
  type Connection,
  type ConnectionInput,
  type ConnectionKind
} from '@shared/connections'
import {
  DEFAULT_PORTS,
  type ConnectionSuggestion,
  type DatabaseFields,
  type MongoOptions,
  type SslMode
} from '@shared/database'
import { PLAIN_KAFKA, type KafkaServer } from '@shared/kafka'
import { useAction } from '../lib/remote'
import { parseMongoUri } from '../lib/mongo-uri'
import { AwsFieldset } from './AwsFieldset'
import { KafkaFieldset } from './KafkaFieldset'
import { ErrorBox } from './ui'

interface ConnectionFormProps {
  /** null cria uma conexão fora de projetos, de qualquer tipo; em um projeto, só bancos */
  projectId: string | null
  /** Conexão a editar; null cria outra */
  connection: Connection | null
  /** Tipo já escolhido ao criar */
  initialKind?: ConnectionKind
  /** Dados deduzidos do projeto, para a pessoa completar */
  suggestion?: ConnectionSuggestion
  onSaved: (connection: Connection) => void
  onRemoved: () => void
  onClose: () => void
}

type ServerFields = Omit<DatabaseFields, 'name' | 'kind'>

const BLANK_SERVER: ServerFields = {
  host: 'localhost',
  port: DEFAULT_PORTS.postgres,
  user: '',
  database: '',
  ssl: 'off',
  readOnly: true
}

const DIRECT_MONGO: MongoOptions = { srv: false, authSource: '', replicaSet: '' }

const FIELD_LABEL: Record<ConnectionSuggestion['missing'][number], string> = {
  user: 'o usuário',
  password: 'a senha',
  database: 'o nome do banco'
}

export function ConnectionForm(props: ConnectionFormProps): React.JSX.Element {
  const { projectId, connection, initialKind, suggestion, onSaved, onRemoved, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(connection?.name ?? suggestion?.name ?? '')
  const [kind, setKind] = useState<ConnectionKind>(
    connection?.kind ?? suggestion?.kind ?? initialKind ?? 'postgres'
  )
  // Cada tipo guarda os próprios campos: trocar de tipo e voltar não perde o que foi digitado
  const [server, setServer] = useState<ServerFields>(
    connection && isDatabase(connection) ? connection : (suggestion ?? BLANK_SERVER)
  )
  const [kafka, setKafka] = useState<KafkaServer>(
    connection?.kind === 'kafka' ? connection : { ...PLAIN_KAFKA, brokers: 'localhost:9092' }
  )
  const [aws, setAws] = useState<AwsSettings>(
    connection?.kind === 'aws' ? connection : { profile: '', region: 'sa-east-1' }
  )
  const [password, setPassword] = useState(suggestion?.password ?? '')
  const [found, setFound] = useState<string | null>(null)
  const action = useAction()
  const kinds = CONNECTION_KINDS.filter(
    (item) => projectId === null || isDatabase({ kind: item.id })
  )

  useEffect(() => dialog.current?.showModal(), [])

  const set = (change: Partial<ServerFields>): void =>
    setServer((current) => ({ ...current, ...change }))

  const input = (): ConnectionInput => {
    const base = { id: connection?.id, projectId, name }
    // Ao editar, campo vazio mantém a senha salva
    const secret = connection && password === '' ? undefined : password
    if (kind === 'kafka') {
      const { brokers, login, user, ssl } = kafka
      return { ...base, kind, brokers, login, user, ssl, password: secret }
    }
    if (kind === 'aws') return { ...base, kind, profile: aws.profile, region: aws.region }
    const { host, port, user, database, ssl, readOnly, mongo } = server
    return {
      ...base,
      kind,
      host,
      port,
      user,
      database,
      ssl,
      readOnly,
      password: secret,
      ...(kind === 'mongo' && { mongo })
    }
  }

  const test = async (): Promise<void> => {
    setFound(null)
    // Dá para testar antes de escolher o nome
    const result = await action.run(
      window.devforge.connections.test({ ...input(), name: name || 'teste' })
    )
    if (result) setFound(result.value)
  }

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const result = await action.run(window.devforge.connections.save(input()))
    if (result) onSaved(result.value)
  }

  const remove = async (): Promise<void> => {
    if (!connection || !window.confirm(`Remover a conexão "${connection.name}"?`)) return
    if (await action.run(window.devforge.connections.remove(connection.id))) onRemoved()
  }

  const mongo = kind === 'mongo' ? (server.mongo ?? DIRECT_MONGO) : null

  /** No MongoDB, colar o endereço inteiro preenche os outros campos. */
  const setHost = (text: string): void => {
    const uri = mongo && parseMongoUri(text)
    if (!uri) return set({ host: text })
    const { password: secret, database, ...fields } = uri
    set({ ...fields, database: database || server.database })
    if (secret) setPassword(secret)
  }

  const passwordField = (
    <label className="field">
      Senha
      <input
        type="password"
        autoFocus={suggestion?.missing.includes('password')}
        value={password}
        placeholder={connection?.passwordSaved ? 'Manter a senha salva' : ''}
        onChange={(event) => setPassword(event.target.value)}
      />
    </label>
  )

  return (
    <dialog ref={dialog} className="dialog" onClose={onClose}>
      <form onSubmit={submit}>
        <h2>{connection ? 'Editar conexão' : 'Nova conexão'}</h2>
        {!connection && (
          <fieldset>
            <legend>Tipo</legend>
            <div className="chips">
              {kinds.map((item) => (
                <label key={item.id} className="chip">
                  <input
                    type="radio"
                    name="kind"
                    checked={item.id === kind}
                    onChange={() => {
                      setKind(item.id)
                      if (item.id !== 'kafka' && item.id !== 'aws') {
                        set({ port: DEFAULT_PORTS[item.id] })
                      }
                    }}
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="field">
          Nome
          <input
            required
            autoFocus={!suggestion}
            maxLength={80}
            value={name}
            placeholder="Banco de dev"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {suggestion && suggestion.missing.length > 0 && (
          <p className="notice">
            O Docker Compose lê {suggestion.missing.map((field) => FIELD_LABEL[field]).join(', ')}{' '}
            de variáveis de ambiente. Preencha para conectar.
          </p>
        )}
        {kind === 'kafka' && (
          <KafkaFieldset value={kafka} onChange={setKafka} passwordField={passwordField} />
        )}
        {kind === 'aws' && (
          <>
            <div className="field-pair">
              <AwsFieldset className="field" value={aws} onChange={setAws} />
            </div>
            <p className="hint">
              Uso as credenciais que já estão neste computador. O app só lê e não guarda chaves.
            </p>
          </>
        )}
        {kind !== 'kafka' && kind !== 'aws' && (
          <>
            <div className="field-pair">
              <label className="field">
                Servidor
                <input
                  required
                  value={server.host}
                  spellCheck={false}
                  onChange={(event) => setHost(event.target.value)}
                />
                {mongo && <span>Pode colar o endereço completo, como o do Atlas.</span>}
              </label>
              <label className="field">
                Porta
                <input
                  required={!mongo?.srv}
                  disabled={mongo?.srv}
                  type="number"
                  min={1}
                  max={65535}
                  value={mongo?.srv ? '' : server.port || ''}
                  onChange={(event) => set({ port: Number(event.target.value) })}
                />
              </label>
              <label className="field">
                Usuário
                <input
                  value={server.user}
                  spellCheck={false}
                  onChange={(event) => set({ user: event.target.value })}
                />
              </label>
              {passwordField}
              <label className="field">
                Nome do banco
                <input
                  required={kind !== 'mysql'}
                  value={server.database}
                  spellCheck={false}
                  onChange={(event) => set({ database: event.target.value })}
                />
              </label>
              <label className="field">
                TLS
                <select
                  value={server.ssl}
                  onChange={(event) => set({ ssl: event.target.value as SslMode })}
                >
                  <option value="off">Desligado</option>
                  <option value="verify">Ligado</option>
                  <option value="insecure">Ligado, sem verificar o certificado</option>
                </select>
              </label>
              {mongo && (
                <>
                  <label className="field">
                    Banco de autenticação
                    <input
                      value={mongo.authSource}
                      placeholder="admin"
                      spellCheck={false}
                      onChange={(event) =>
                        set({ mongo: { ...mongo, authSource: event.target.value } })
                      }
                    />
                  </label>
                  {!mongo.srv && (
                    <label className="field">
                      Replica set
                      <input
                        value={mongo.replicaSet}
                        placeholder="Nenhum"
                        spellCheck={false}
                        onChange={(event) =>
                          set({ mongo: { ...mongo, replicaSet: event.target.value } })
                        }
                      />
                    </label>
                  )}
                </>
              )}
            </div>
            {mongo && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={mongo.srv}
                  onChange={({ target }) =>
                    set({
                      mongo: { ...mongo, srv: target.checked },
                      // O Atlas só aceita conexão criptografada
                      ...(target.checked && server.ssl === 'off' && { ssl: 'verify' })
                    })
                  }
                />
                MongoDB Atlas ou outro endereço mongodb+srv
              </label>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={server.readOnly}
                onChange={(event) => set({ readOnly: event.target.checked })}
              />
              Somente leitura: o banco recusa qualquer alteração. Use em produção.
            </label>
          </>
        )}
        <ErrorBox>{action.error}</ErrorBox>
        {found && (
          <p className="notice" role="status">
            Conectou: {found}
          </p>
        )}
        <div className="row">
          <button className="button primary" disabled={action.busy}>
            Salvar
          </button>
          <button type="button" className="button" disabled={action.busy} onClick={test}>
            Testar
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
