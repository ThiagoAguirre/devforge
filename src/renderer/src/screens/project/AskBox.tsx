import { useState, type FormEvent } from 'react'
import { AGENTS, type AgentId } from '@shared/types'
import { ErrorBox } from '../../components/ui'
import { useAction } from '../../lib/remote'

const HISTORY_LIMIT = 6

export function AskBox(props: { projectId: string; agent: AgentId }): React.JSX.Element {
  const { projectId, agent } = props
  const [text, setText] = useState('')
  const [history, setHistory] = useState<{ question: string; answer: string }[]>([])
  const [pending, setPending] = useState<{ id: string; question: string } | null>(null)
  const action = useAction()
  const agentLabel = AGENTS.find((item) => item.id === agent)!.label

  const ask = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const question = text.trim()
    if (!question || action.busy) return
    const id = crypto.randomUUID()
    setPending({ id, question })
    setText('')
    const result = await action.run(
      window.devforge.ai.ask(
        { projectId, agent, mode: 'chat', text: question, history: history.slice(-HISTORY_LIMIT) },
        id
      )
    )
    setPending(null)
    if (result) setHistory((list) => [...list, { question, answer: result.value.text }])
    // Devolve a pergunta para a pessoa poder tentar de novo
    else setText((current) => current || question)
  }

  return (
    <section className="chat" aria-label="Perguntas sobre o projeto">
      {history.map((item, i) => (
        <article key={i}>
          <strong>{item.question}</strong>
          <p>{item.answer}</p>
        </article>
      ))}
      {pending && (
        <article role="status">
          <strong>{pending.question}</strong>
          <p className="hint">O {agentLabel} está lendo o projeto…</p>
        </article>
      )}
      <ErrorBox>{action.error}</ErrorBox>
      <form className="ask" onSubmit={ask}>
        <input
          aria-label="Pergunte à IA sobre o projeto"
          placeholder="Pergunte sobre o banco, os containers ou a arquitetura"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {pending ? (
          <button
            type="button"
            className="button small"
            onClick={() => void window.devforge.requests.cancel(pending.id)}
          >
            Cancelar
          </button>
        ) : (
          <button className="button small primary" disabled={!text.trim()}>
            Perguntar
          </button>
        )}
      </form>
      <p className="hint">
        Responde pelo {agentLabel} instalado neste computador, só com leitura dos arquivos.
      </p>
    </section>
  )
}
