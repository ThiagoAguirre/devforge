import { useState, type FormEvent } from 'react'
import { Modal } from '../components/Modal'
import { ErrorBox } from '../components/ui'
import { useAction } from '../lib/remote'

interface CloneDialogProps {
  onProject: (id: string) => void
  onClose: () => void
}

/** Baixa um repositório e já abre como projeto. */
export function CloneDialog({ onProject, onClose }: CloneDialogProps): React.JSX.Element {
  const [url, setUrl] = useState('')
  const [requestId, setRequestId] = useState<string | null>(null)
  const action = useAction()

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const id = crypto.randomUUID()
    setRequestId(id)
    const result = await action.run(window.devforge.git.clone(url, id))
    setRequestId(null)
    if (result?.value) onProject(result.value.id)
  }
  const cancel = (): void => {
    if (requestId) void window.devforge.requests.cancel(requestId)
  }

  return (
    <Modal
      title="Clonar um repositório"
      onClose={() => {
        cancel()
        onClose()
      }}
    >
      <form onSubmit={submit}>
        <label className="field">
          Endereço
          <input
            required
            autoFocus
            spellCheck={false}
            placeholder="https://github.com/dono/projeto.git"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />
          <span>GitHub, GitLab ou outro servidor. É o endereço do botão Code, no site.</span>
        </label>
        <p className="hint">
          Repositórios privados usam o login do Git que já existe neste computador.
        </p>
        <ErrorBox>{action.error}</ErrorBox>
        <div className="toolbar">
          <button className="button primary" disabled={!!requestId || url.trim() === ''}>
            {requestId ? 'Baixando…' : 'Escolher a pasta e baixar'}
          </button>
          {requestId && (
            <button type="button" className="button" onClick={cancel}>
              Cancelar
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}
