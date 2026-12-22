import { useCallback, useState } from 'react'
import {
  missingIn,
  situationOf,
  variablesOf,
  type EnvironmentFile,
  type EnvironmentFolder,
  type Situation
} from '@shared/environments'
import { Empty, ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'

const SITUATION: Record<Exclude<Situation, 'inherited'>, string> = {
  filled: 'Preenchida',
  empty: 'Vazia',
  missing: 'Falta'
}

/** Atenção é o que falta ou está vazio; um modelo pode ter nomes sem valor. */
const needsCare = (folder: EnvironmentFolder, name: string): boolean =>
  folder.files.some((file) => {
    const situation = situationOf(folder, file, name)
    return situation === 'missing' || (situation === 'empty' && !file.template)
  })

function FolderTable(props: {
  folder: EnvironmentFolder
  onlyCare: boolean
  busy: boolean
  onAdd: (file: EnvironmentFile, names: string[]) => void
}): React.JSX.Element {
  const { folder, onlyCare, busy, onAdd } = props
  const all = variablesOf(folder)
  const names = onlyCare ? all.filter((name) => needsCare(folder, name)) : all
  return (
    <div className="table-scroll">
      <table className="env-table">
        <thead>
          <tr>
            <th scope="col">Variável</th>
            {folder.files.map((file) => {
              const missing = missingIn(folder, file)
              return (
                <th key={file.name} scope="col">
                  <code>{file.name}</code>
                  <small>
                    {file.template
                      ? 'Modelo'
                      : file.base
                        ? `Completa ${file.base}`
                        : `${Object.keys(file.variables).length} de ${all.length}`}
                  </small>
                  {missing.length > 0 && (
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => onAdd(file, missing)}
                    >
                      Acrescentar {missing.length === 1 ? 'a que falta' : `as ${missing.length}`}
                    </button>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {names.map((name) => (
            <tr key={name}>
              <th scope="row">
                <code>{name}</code>
              </th>
              {folder.files.map((file) => {
                const situation = situationOf(folder, file, name)
                const quiet = situation === 'empty' && file.template
                return (
                  <td key={file.name}>
                    <span className={`env-state is-${quiet ? 'quiet' : situation}`}>
                      {situation === 'inherited' ? `Vem de ${file.base}` : SITUATION[situation]}
                    </span>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {names.length === 0 && (
        <p className="pad hint">
          {all.length === 0
            ? 'Os arquivos desta pasta não têm variáveis.'
            : 'Tudo certo: todas estão em todos os arquivos e preenchidas.'}
        </p>
      )}
    </div>
  )
}

/** Compara os arquivos .env. O processo principal nunca manda os valores para cá. */
export function EnvironmentsModule({ projectId }: { projectId: string }): React.JSX.Element {
  const load = useCallback(() => window.devforge.environments.read(projectId), [projectId])
  const { data: folders, error, reload } = useRemote(load)
  const [onlyCare, setOnlyCare] = useState(false)
  const action = useAction()

  const add = async (
    folder: EnvironmentFolder,
    file: EnvironmentFile,
    names: string[]
  ): Promise<void> => {
    const shown = names.slice(0, 12).join('\n')
    const rest = names.length > 12 ? `\ne mais ${names.length - 12}` : ''
    const question = `Acrescentar em ${file.name}, sem valor?\n\n${shown}${rest}`
    if (!window.confirm(question)) return
    if (
      await action.run(window.devforge.environments.addMissing(projectId, folder.path, file.name))
    )
      await reload()
  }

  return (
    <section className="environments">
      <ErrorBox>{action.error ?? error}</ErrorBox>
      {folders?.length === 0 && (
        <Empty title="Nenhum arquivo .env">
          Crie arquivos como .env.example, .env e .env.production na pasta do projeto para comparar
          as variáveis de cada ambiente.
        </Empty>
      )}
      {folders && folders.length > 0 && (
        <>
          <div className="toolbar">
            <label className="check">
              <input
                type="checkbox"
                checked={onlyCare}
                onChange={(event) => setOnlyCare(event.target.checked)}
              />
              Só o que falta ou está vazio
            </label>
            <button className="button small" onClick={() => void reload()}>
              Atualizar
            </button>
            <span className="hint">Os valores nunca aparecem aqui nem saem dos arquivos.</span>
          </div>
          {folders.map((folder) => (
            <section key={folder.path} aria-label={folder.path || 'Raiz do projeto'}>
              {folders.length > 1 && <h2>{folder.path || 'Raiz do projeto'}</h2>}
              <FolderTable
                folder={folder}
                onlyCare={onlyCare}
                busy={action.busy}
                onAdd={(file, names) => void add(folder, file, names)}
              />
            </section>
          ))}
        </>
      )}
    </section>
  )
}
