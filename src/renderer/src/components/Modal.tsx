import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icon'

interface ModalProps {
  title: string
  className?: string
  onClose: () => void
  children: ReactNode
}

/** Janela sobre a tela. Esc também fecha. */
export function Modal(props: ModalProps): React.JSX.Element {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={`dialog modal ${props.className ?? ''}`}
      aria-label={props.title}
      onClose={props.onClose}
      // As teclas usadas aqui não são atalhos da tela de trás
      onKeyDown={(event) => event.stopPropagation()}
    >
      <header>
        <h2>{props.title}</h2>
        <button className="icon-button" aria-label="Fechar" onClick={() => dialog.current?.close()}>
          <Icon name="close" size={17} />
        </button>
      </header>
      {props.children}
    </dialog>
  )
}
