import { matches } from '../../../lib/search'
import { LOCAL } from '@shared/workspace'
import { useCallback, useState, type FormEvent } from 'react'
import type { KafkaMessage, KafkaOverview } from '@shared/kafka'
import { Empty, ErrorBox, Tabs } from '../../../components/ui'
import { useAction, useRemote } from '../../../lib/remote'
import { Learn } from './Learn'

type Tab = 'cluster' | 'learn'

export function KafkaModule({ projectId }: { projectId: string }): React.JSX.Element {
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
      {tab === 'cluster' ? <Cluster projectId={projectId} /> : <Learn />}
    </>
  )
}

function Cluster({ projectId }: { projectId: string }): React.JSX.Element {
  const api = window.devforge.kafka
  const saved = useRemote(useCallback(() => api.brokers(projectId), [api, projectId]))
  const [typed, setTyped] = useState<string | null>(null)
  const [overview, setOverview] = useState<KafkaOverview | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const action = useAction()
  const address = typed ?? saved.data ?? ''

  const connect = async (): Promise<void> => {
    setNotice(null)
    const result = await action.run(api.connect(projectId, address))
    setOverview(result?.value ?? null)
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
          void connect()
        }}
      >
        <label className="inline-field">
          Broker
          <input
            value={address}
            spellCheck={false}
            disabled={action.busy}
            onChange={(event) => {
              setTyped(event.target.value)
              setOverview(null)
            }}
          />
        </label>
        <button className="button small accent" disabled={action.busy || !address}>
          {action.busy ? 'Aguarde…' : overview ? 'Atualizar' : 'Conectar'}
        </button>
        {projectId !== LOCAL && !overview && (
          <button type="button" className="button small" onClick={addToCompose}>
            Adicionar Kafka ao projeto
          </button>
        )}
      </form>
      <ErrorBox>{action.error ?? saved.error}</ErrorBox>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {overview ? (
        <Topics projectId={projectId} overview={overview} onChanged={connect} />
      ) : (
        !action.error && (
          <Empty title="Conecte um broker">
            Funciona com Kafka sem senha, como o de desenvolvimento no Docker.
          </Empty>
        )
      )}
    </>
  )
}

interface TopicsProps {
  projectId: string
  overview: KafkaOverview
  onChanged: () => Promise<void>
}

function Topics({ projectId, overview, onChanged }: TopicsProps): React.JSX.Element {
  const api = window.devforge.kafka
  const [filter, setFilter] = useState('')
  const [find, setFind] = useState('')
  const [topic, setTopic] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [partitions, setPartitions] = useState(3)
  const [key, setKey] = useState('')
  const [value, setValue] = useState('')
  const [messages, setMessages] = useState<KafkaMessage[] | null>(null)
  const action = useAction()

  const open = async (next: string): Promise<void> => {
    if (next !== topic) {
      setMessages(null)
      setFind('')
    }
    setTopic(next)
    const result = await action.run(api.messages(projectId, next))
    if (result) setMessages(result.value)
  }

  const create = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!(await action.run(api.createTopic(projectId, { name, partitions })))) return
    setName('')
    await onChanged()
  }

  const send = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!topic || !(await action.run(api.produce(projectId, { topic, key, value })))) return
    setValue('')
    await open(topic)
  }

  return (
    <>
      <ErrorBox>{action.error}</ErrorBox>
      <div className="split">
        <div className="stack">
          <h2>Tópicos</h2>
          <input
            className="tool-filter"
            type="search"
            aria-label="Filtrar tópicos"
            placeholder="Buscar tópico"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && !overview.topics.some((t) => matches(filter, t.name)) && (
            <p className="hint">Nenhum resultado.</p>
          )}
          {overview.topics.length === 0 && <p className="hint">Nenhum tópico ainda.</p>}
          <ul className="menu" aria-label="Tópicos">
            {overview.topics
              .filter((t) => matches(filter, t.name))
              .map((item) => (
                <li key={item.name}>
                  <button
                    disabled={action.busy}
                    aria-current={item.name === topic}
                    onClick={() => open(item.name)}
                  >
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
              <div className="toolbar">
                <h2>{topic}</h2>
                <button className="button small" disabled={action.busy} onClick={() => open(topic)}>
                  Atualizar mensagens
                </button>
              </div>
              <input
                type="search"
                className="tool-filter"
                placeholder="Filtrar mensagens recebidas"
                aria-label="Filtrar mensagens"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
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
                      {messages
                        .filter((m) => matches(find, m.key, m.value, m.partition, m.offset))
                        .map((message) => (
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
