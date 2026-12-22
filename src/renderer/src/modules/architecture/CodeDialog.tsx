import { useMemo, useState } from 'react'
import type { Diagram } from '@shared/diagram'
import { Modal } from '../../components/Modal'
import { Empty, ErrorBox, Tabs } from '../../components/ui'
import { useAction } from '../../lib/remote'
import { toCompose } from './codegen/compose'
import { toTerraform } from './codegen/terraform'

export type CodeTarget = 'compose' | 'terraform'

const TARGETS = {
  compose: { label: 'Docker Compose', generate: toCompose },
  terraform: { label: 'Terraform', generate: toTerraform }
}

interface CodeDialogProps {
  diagram: Diagram
  target: CodeTarget
  onClose: () => void
}

/** Mostra os arquivos antes de salvar, com o que ainda depende da pessoa. */
export function CodeDialog({ diagram, target, onClose }: CodeDialogProps): React.JSX.Element {
  const { label, generate } = TARGETS[target]
  const { files, notes } = useMemo(() => generate(diagram, diagram.name), [diagram, generate])
  const [chosen, setChosen] = useState(
    // No Terraform, os serviços interessam mais que a configuração
    () => (files.find((file) => file.name === 'services.tf') ?? files[0]).name
  )
  const [done, setDone] = useState<string | null>(null)
  const action = useAction()
  const file = files.find((item) => item.name === chosen) ?? files[0]
  const empty =
    target === 'terraform'
      ? !files.some((item) => item.name === 'services.tf' || item.name === 'network.tf')
      : /^services: \{\}$/m.test(files[0].content)

  const saveAll = async (): Promise<void> => {
    const result = await action.run(window.devforge.architecture.saveCode(files))
    if (result?.value) setDone(`Salvo em ${result.value}`)
  }

  return (
    <Modal title={`${diagram.name} em ${label}`} className="code-dialog" onClose={onClose}>
      {empty ? (
        <Empty title="Nada para gerar">
          {target === 'terraform'
            ? 'O Terraform usa os serviços da AWS do desenho. Troque as peças por serviços da AWS, ou gere um Docker Compose.'
            : 'As peças deste desenho não rodam em containers.'}
        </Empty>
      ) : (
        <>
          <Tabs
            label="Arquivos"
            tabs={files.map(({ name }) => ({ id: name, label: name }))}
            active={file.name}
            onSelect={setChosen}
          />
          <pre className="code-preview" tabIndex={0}>
            {file.content}
          </pre>
          {notes.length > 0 && (
            <section>
              <h3>Antes de usar</h3>
              <ul>
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </section>
          )}
          <ErrorBox>{action.error}</ErrorBox>
          <div className="toolbar">
            <button
              className="button primary"
              disabled={action.busy}
              onClick={() => void saveAll()}
            >
              Salvar em uma pasta
            </button>
            <button
              className="button"
              onClick={async () => {
                await navigator.clipboard.writeText(file.content)
                setDone(`${file.name} copiado.`)
              }}
            >
              Copiar {file.name}
            </button>
            {done && <span className="hint">{done}</span>}
          </div>
        </>
      )}
    </Modal>
  )
}
