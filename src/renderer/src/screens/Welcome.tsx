import { useState } from 'react'
import { Icon, type IconName } from '../components/Icon'
import { Modal } from '../components/Modal'
import { GUIDE } from '../content/guide'

interface Step {
  title: string
  body: React.JSX.Element
}

const place = (icon: IconName, title: string, text: string): React.JSX.Element => (
  <li key={title}>
    <Icon name={icon} />
    <span>
      <strong>{title}</strong>
      {text}
    </span>
  </li>
)

const STEPS: Step[] = [
  {
    title: 'Bem-vindo ao DevForge',
    body: (
      <>
        <p>
          O DevForge junta em uma janela o que você usa para desenvolver: bancos, containers,
          terminal, APIs, nuvem e o desenho da arquitetura.
        </p>
        <p>
          Tudo fica no seu computador. As senhas são cifradas pelo cofre do sistema, e nada roda ou
          muda sem o seu clique.
        </p>
      </>
    )
  },
  {
    title: 'Três jeitos de começar',
    body: (
      <ul className="welcome-places">
        {place(
          'folder',
          'Abrir pasta ou clonar',
          'Vira um projeto. O app descobre sozinho a linguagem, o banco, os containers e como rodar.'
        )}
        {place(
          'plug',
          'Nova conexão',
          'Para acessar um banco, um Kafka ou uma conta da AWS sem ter um projeto.'
        )}
        {place(
          'tool',
          'Ferramentas',
          'Redis, Docker, cliente HTTP e arquiteturas funcionam direto, pelo menu ao lado.'
        )}
      </ul>
    )
  },
  {
    title: 'O que tem aqui dentro',
    body: (
      <ul className="welcome-topics">
        {GUIDE.flatMap((group) => group.topics).map((topic) => (
          <li key={topic.id}>
            <Icon name={topic.icon} size={17} /> {topic.title}
          </li>
        ))}
      </ul>
    )
  }
]

interface WelcomeProps {
  onGuide: () => void
  onClose: () => void
}

/** Apresentação do app. Aparece na primeira vez e quando a pessoa pede. */
export function Welcome({ onGuide, onClose }: WelcomeProps): React.JSX.Element {
  const [step, setStep] = useState(0)
  const { title, body } = STEPS[step]
  const last = step === STEPS.length - 1
  return (
    <Modal title={title} className="welcome" onClose={onClose}>
      <div className="welcome-body">
        {body}
        {last && (
          <p className="hint">
            Cada tela se explica na primeira visita, e o botão “Como funciona” traz a explicação de
            volta.
          </p>
        )}
      </div>
      <footer>
        <span className="hint">
          {step + 1} de {STEPS.length}
        </span>
        {step > 0 && (
          <button className="button" onClick={() => setStep(step - 1)}>
            Voltar
          </button>
        )}
        {last ? (
          <>
            <button className="button" onClick={onGuide}>
              Ver o guia completo
            </button>
            <button className="button primary" onClick={onClose}>
              Começar
            </button>
          </>
        ) : (
          <button className="button primary" onClick={() => setStep(step + 1)}>
            Próximo
          </button>
        )}
      </footer>
    </Modal>
  )
}
