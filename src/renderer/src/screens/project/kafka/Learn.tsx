import { useState, type FormEvent } from 'react'
import { KAFKA_LESSONS } from '../../../content/kafka-lessons'
import { assign, partitionFor, type SimulatedMessage } from '../../../lib/kafka-simulator'

const SIZES = [1, 2, 3, 4, 5, 6]

export function Learn(): React.JSX.Element {
  const [lesson, setLesson] = useState(KAFKA_LESSONS[0])
  return (
    <div className="split">
      <ul className="menu" aria-label="Lições">
        {KAFKA_LESSONS.map((item) => (
          <li key={item.id}>
            <button aria-current={item.id === lesson.id} onClick={() => setLesson(item)}>
              {item.title}
            </button>
          </li>
        ))}
      </ul>
      <article className="reading">
        <h2>{lesson.title}</h2>
        {lesson.text.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <p className="notice">Experimente: {lesson.exercise}</p>
        <Simulator />
      </article>
    </div>
  )
}

function Simulator(): React.JSX.Element {
  const [partitions, setPartitions] = useState(3)
  const [consumers, setConsumers] = useState(2)
  const [key, setKey] = useState('pedido-1')
  const [messages, setMessages] = useState<SimulatedMessage[]>([])
  const owners = assign(partitions, consumers)
  const idle = Math.max(0, consumers - partitions)

  const send = (event: FormEvent): void => {
    event.preventDefault()
    setMessages((list) => {
      const partition = partitionFor(key, list.length, partitions)
      const offset = list.filter((message) => message.partition === partition).length
      return [...list, { id: list.length + 1, key, partition, offset }]
    })
  }

  return (
    <section className="simulator" aria-label="Simulador">
      <form className="toolbar" onSubmit={send}>
        <label className="inline-field">
          Partições
          <select
            value={partitions}
            onChange={(event) => {
              setPartitions(Number(event.target.value))
              setMessages([])
            }}
          >
            {SIZES.map((size) => (
              <option key={size}>{size}</option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Consumidores
          <select value={consumers} onChange={(event) => setConsumers(Number(event.target.value))}>
            {SIZES.map((size) => (
              <option key={size}>{size}</option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Chave
          <input
            value={key}
            maxLength={30}
            placeholder="sem chave"
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        <button className="button small accent">Enviar mensagem</button>
        {messages.length > 0 && (
          <button type="button" className="text-button" onClick={() => setMessages([])}>
            Limpar
          </button>
        )}
      </form>
      <ol className="partitions">
        {owners.map((owner, partition) => (
          <li key={partition}>
            <span>Partição {partition}</span>
            <div className="log">
              {messages
                .filter((message) => message.partition === partition)
                .map((message) => (
                  <span key={message.id}>
                    <small>{message.offset}</small>
                    {message.key || 'sem chave'}
                  </span>
                ))}
            </div>
            <span>lida pelo consumidor {owner + 1}</span>
          </li>
        ))}
      </ol>
      {idle > 0 && (
        <p className="hint">
          {idle === 1 ? '1 consumidor parado' : `${idle} consumidores parados`}: há mais
          consumidores do que partições.
        </p>
      )}
    </section>
  )
}
