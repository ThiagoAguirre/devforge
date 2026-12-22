import { useState } from 'react'
import { Icon } from '../components/Icon'
import { Empty } from '../components/ui'
import { GUIDE, type GuideTopic } from '../content/guide'
import { matches } from '../lib/search'

const WHERE: Record<GuideTopic['where'], string> = {
  home: 'Na tela inicial',
  project: 'Dentro de um projeto',
  both: 'Na tela inicial e nos projetos'
}

interface GuideModuleProps {
  /** Abre a tela do assunto; null quando ela só existe dentro de um projeto */
  opener: (topic: string) => (() => void) | null
  onWelcome: () => void
}

/** Todas as telas do app, com o que são e o que dá para fazer nelas. */
export function GuideModule({ opener, onWelcome }: GuideModuleProps): React.JSX.Element {
  const [search, setSearch] = useState('')
  const groups = GUIDE.map((group) => ({
    ...group,
    topics: group.topics.filter((topic) =>
      matches(search, topic.title, topic.what, ...topic.can, topic.tip ?? '')
    )
  })).filter((group) => group.topics.length > 0)
  return (
    <div className="guide">
      <div className="toolbar">
        <input
          type="search"
          aria-label="Procurar no guia"
          placeholder="O que você quer fazer?"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <button className="button" onClick={onWelcome}>
          Ver a apresentação
        </button>
      </div>
      {groups.length === 0 && (
        <Empty title="Nada com esse nome">Tente outra palavra, como banco ou deploy.</Empty>
      )}
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h2>{group.title}</h2>
          <div className="guide-topics">
            {group.topics.map((topic) => {
              const open = opener(topic.id)
              return (
                <article key={topic.id} className="card">
                  <h3>
                    <Icon name={topic.icon} /> {topic.title}
                  </h3>
                  <p>{topic.what}</p>
                  <ul>
                    {topic.can.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  {topic.tip && <p className="guide-tip">{topic.tip}</p>}
                  <footer>
                    <span className="hint">{WHERE[topic.where]}</span>
                    {open && (
                      <button className="button small" onClick={open}>
                        Abrir
                      </button>
                    )}
                  </footer>
                </article>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
