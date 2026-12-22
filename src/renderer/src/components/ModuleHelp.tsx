import { findTopic } from '../content/guide'
import { setHelpOpen, useHelpOpen } from '../lib/preferences'
import { Icon } from './Icon'

/** Botão do cabeçalho que reabre a explicação da tela. */
export function HelpButton({ topic }: { topic: string }): React.JSX.Element | null {
  const open = useHelpOpen(topic)
  if (!findTopic(topic)) return null
  return (
    <button className="button small" aria-expanded={open} onClick={() => setHelpOpen(topic, !open)}>
      <Icon name="help" size={16} /> Como funciona
    </button>
  )
}

/** Explica a tela na primeira visita, até a pessoa fechar. */
export function ModuleHelp({ topic }: { topic: string }): React.JSX.Element | null {
  const open = useHelpOpen(topic)
  const found = findTopic(topic)
  if (!open || !found) return null
  return (
    <section className="module-help" aria-label={`Como funciona: ${found.title}`}>
      <Icon name={found.icon} />
      <div>
        <p>{found.what}</p>
        <ul>
          {found.can.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        {found.tip && <p className="hint">{found.tip}</p>}
      </div>
      <button className="button small" onClick={() => setHelpOpen(topic, false)}>
        Entendi
      </button>
    </section>
  )
}
