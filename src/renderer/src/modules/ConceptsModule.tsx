import { useCallback, useState } from 'react'
import { ErrorBox } from '../components/ui'
import { CONCEPTS } from '../content/concepts'
import { useAction, useRemote } from '../lib/remote'

export function ConceptsModule({ projectId }: { projectId: string | null }): React.JSX.Element {
  const saved = useRemote(
    useCallback(() => window.devforge.checklists.done(projectId), [projectId])
  )
  const [changed, setChanged] = useState<string[] | null>(null)
  const [concept, setConcept] = useState(CONCEPTS[0])
  const action = useAction()
  const done = new Set(changed ?? saved.data ?? [])

  const toggle = (id: string): void => {
    const next = new Set(done)
    if (!next.delete(id)) next.add(id)
    setChanged([...next])
    void action.run(window.devforge.checklists.save(projectId, [...next]))
  }

  return (
    <div className="split">
      <ul className="menu" aria-label="Conceitos">
        {CONCEPTS.map((item) => (
          <li key={item.id}>
            <button aria-current={item.id === concept.id} onClick={() => setConcept(item)}>
              <span>{item.title}</span>
              <small>
                {item.checklist.filter((check) => done.has(check.id)).length}/
                {item.checklist.length}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <article className="reading">
        <h2>{concept.title}</h2>
        {concept.summary.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <h3>{projectId === null ? 'Checklist' : 'Checklist deste projeto'}</h3>
        <ErrorBox>{saved.error ?? action.error}</ErrorBox>
        {concept.checklist.map((item) => (
          <label key={item.id} className="check">
            <input
              type="checkbox"
              // Antes de carregar, marcar apagaria o que já estava salvo
              disabled={!saved.data}
              checked={done.has(item.id)}
              onChange={() => toggle(item.id)}
            />
            {item.text}
          </label>
        ))}
      </article>
    </div>
  )
}
