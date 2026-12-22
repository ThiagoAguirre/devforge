import { useCallback, useMemo, useState, type FormEvent } from 'react'
import type { Connection } from '@shared/connections'
import type { KafkaMessage, KafkaOverview, KafkaSource } from '@shared/kafka'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { Learn } from './Learn'

type Tab = 'cluster' | 'learn'

type KafkaConnection = Extract<Connection, { kind: 'kafka' }>

type KafkaModuleProps =
  | { projectId: string; connection?: undefined }
  /** Conexão salva: já entra conectada */
  | { projectId: null; connection: KafkaConnection }

export function KafkaModule(props: KafkaModuleProps): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('cluster')
  return (
    <>
      <Tabs<Tab>
        label="Kafka"
        active={tab}
        onSelect={setTab}
        tabs={[
          { id: 'cluster', label: 'Meu Kafka' },
          { id: 'learn', label: 'Aprender' }
        ]}
      />
      {tab === 'learn' && <Learn />}
      {tab === 'cluster' &&
        (props.projectId === null ? (
          <Cluster connectionId={props.connection.id} projectId={null} />
        ) : (
          <ProjectCluster projectId={props.projectId} />
        ))}
    </>
  )
}

function ProjectCluster({ projectId }: { projectId: string }): React.JSX.Element {
  const api = window.devforge.kafka
  const saved = useRemote(useCallback(() => api.source(projectId), [api, projectId]))
  const connections = useRemote(useCallback(() => window.devforge.connections.list(), []))
  const [chosen, setChosen] = useState<KafkaSource | null>(null)
  const [connected, setConnected] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()
  const source = chosen ?? saved.data
  const connectionId = source && 'connectionId' in source ? source.connectionId : ''
  const address = source && 'brokers' in source ? source.brokers : ''
  const options = connections.data?.filter((item) => item.kind === 'kafka') ?? []

  const choose = (next: KafkaSource): void => {
    setChosen(next)
    setConnected(false)
  }

  const addToCompose = async (): Promise<void> => {
    if (
      !window.confirm('Vou acrescentar um serviço kafka ao Docker Compose do projeto. Continuar?')
    )
      return
    const result = await action.run(api.addToCompose(projectId))
    if (result) {
      setNotice(`Pronto: kafka está em ${result.value}. Suba o ambiente na visão geral e conecte.`)
    }
  }

  return (
    <>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault()
          setNotice(null)
          setConnected(true)
        }}
      >
        {options.length > 0 && (
          <label className="inline-field">
            Conexão
            <select
              value={connectionId}
              onChange={({ target }) =>
                choose(
                  target.value ? { connectionId: target.value } : { brokers: 'localhost:9092' }
                )
              }
            >
              <option value="">Digitar o endereço</option>
              {options.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {!connectionId && (
          <label className="inline-field">
            Broker
            <input
              value={address}
              spellCheck={false}
              onChange={(event) => choose({ brokers: event.target.value })}
            />
          </label>
        )}
        {!connected && (
          <>
            <button className="button small accent" disabled={!connectionId && !address}>
              Conectar
            </button>
            <button
              type="button"
              className="button small"
              disabled={action.busy}
              onClick={addToCompose}
            >
              Adicionar Kafka ao projeto
            </button>
          </>
        )}
      </form>
      <ErrorBox>{action.error ?? saved.error ?? connections.error}</ErrorBox>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {connected ? (
        <Cluster
          key={connectionId || address}
          {...(connectionId ? { connectionId } : { brokers: address })}
          projectId={projectId}
          onDisconnect={() => setConnected(false)}
        />
      ) : (
        <Empty title="Conecte um broker">
          Digite o endereço de um Kafka sem senha. Para usar senha ou TLS, salve uma conexão Kafka
          no Início e escolha aqui.
        </Empty>
      )}
    </>
  )
}

interface ClusterProps {
  /** Um dos dois */
  connectionId?: string
  brokers?: string
  projectId: string | null
  onDisconnect?: () => void
}

function Cluster(props: ClusterProps): React.JSX.Element {
  const { connectionId, brokers = '', projectId, onDisconnect } = props
  const source = useMemo<KafkaSource>(
    () => (connectionId ? { connectionId } : { brokers }),
    [connectionId, brokers]
  )
  const { data, error, loading, reload } = useRemote(
    useCallback(() => window.devforge.kafka.connect(source, projectId), [source, projectId])
  )
  return (
    <>
      <ErrorBox>{error}</ErrorBox>
      <div className="toolbar">
        {loading && !data && <span className="path">Conectando…</span>}
        <button className="button small" disabled={loading} onClick={reload}>
          {error ? 'Tentar de novo' : 'Atualizar'}
        </button>
        {onDisconnect && (
          <button className="button small" onClick={onDisconnect}>
            Desconectar
          </button>
        )}
      </div>
      {data && <Topics source={source} overview={data} onChanged={reload} />}
    </>
  )
}

interface TopicsProps {
  source: KafkaSource
  overview: KafkaOverview
  onChanged: () => Promise<void>
}

function Topics({ source, overview, onChanged }: TopicsProps): React.JSX.Element {
  const api = window.devforge.kafka
  const [topic, setTopic] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [partitions, setPartitions] = useState(3)
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  const [messages, setMessages] = useState<KafkaMessage[] | null>(null)
  const action = useAction()

  const open = async (next: string): Promise<void> => {
    if (next !== topic) setMessages(null)
    setTopic(next)
    const result = await action.run(api.messages(source, next))
    if (result) setMessages(result.value)
  }

  const create = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!(await action.run(api.createTopic(source, { name, partitions })))) return
    setName('')
    await onChanged()
  }

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!topic || !(await action.run(api.produce(source, { topic, key, value })))) return
    setValue('')
    await open(topic)
  }

  return (
    <>
      <ErrorBox>{action.error}</ErrorBox>
      <div className="split">
        <div className="stack">
          <h2>Tópicos</h2>
          {overview.topics.length === 0 && <p className="hint">Nenhum tópico ainda.</p>}
          <ul className="menu" aria-label="Tópicos">
            {overview.topics.map((item) => (
              <li key={item.name}>
                <button aria-current={item.name === topic} onClick={() => open(item.name)}>
                  <span>{item.name}</span>
                  <small>
                    {item.messages} msg · {item.partitions}p
                  </small>
                </button>
              </li>
            ))}
          </ul>
          <form className="stack" onSubmit={create}>
            <label className="field">
              Novo tópico
              <input
                required
                value={name}
                placeholder="pedidos"
                spellCheck={false}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label className="field">
              Partições
              <input
                type="number"
                min={1}
                max={100}
                value={partitions || ''}
                onChange={(event) => setPartitions(Number(event.target.value))}
              />
            </label>
            <button className="button small" disabled={action.busy}>
              Criar tópico
            </button>
          </form>
          <h2>Grupos</h2>
          {overview.groups.length === 0 && <p className="hint">Nenhum grupo consumindo.</p>}
          <ul className="facts">
            {overview.groups.map((group) => (
              <li key={group.id}>
                <span>{group.id}</span>
                <span>atraso {group.lag}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="stack">
          {!topic && <Empty title="Escolha um tópico">Para ver e enviar mensagens.</Empty>}
          {topic && (
            <>
              <h2>{topic}</h2>
              <form className="toolbar" onSubmit={send}>
                <input
                  aria-label="Chave"
                  placeholder="Chave (opcional)"
                  value={key}
                  onChange={(event) => setKey(event.target.value)}
                />
                <input
                  className="grow"
                  aria-label="Mensagem"
                  placeholder="Mensagem"
                  required
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
                <button className="button small accent" disabled={action.busy}>
                  Enviar
                </button>
              </form>
              {messages?.length === 0 && <p className="hint">Este tópico está vazio.</p>}
              {messages && messages.length > 0 && (
                <div className="table-scroll" tabIndex={0} aria-label="Mensagens">
                  <table>
                    <thead>
                      <tr>
                        <th>Quando</th>
                        <th>Partição</th>
                        <th>Offset</th>
                        <th>Chave</th>
                        <th>Mensagem</th>
                      </tr>
                    </thead>
                    <tbody>
                      {messages.map((message) => (
                        <tr key={`${message.partition}:${message.offset}`}>
                          <td>{new Date(message.timestamp).toLocaleString('pt-BR')}</td>
                          <td>{message.partition}</td>
                          <td>{message.offset}</td>
                          <td className={message.key === null ? 'null' : ''}>
                            {message.key ?? 'sem chave'}
                          </td>
                          <td title={message.value ?? undefined}>{message.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  )
}
