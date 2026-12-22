import { useCallback, useState, type FormEvent } from 'react'
import type { GitFile, GitFileAction, GitStatus } from '@shared/git'
import { Icon } from '../../components/Icon'
import { Empty, ErrorBox } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { DiffView } from './DiffView'

const LETTER: Record<string, string> = {
  M: 'Alterado',
  A: 'Novo',
  D: 'Apagado',
  R: 'Renomeado',
  C: 'Copiado',
  T: 'Mudou de tipo',
  U: 'Em conflito'
}

interface Selection {
  path: string
  staged: boolean
}

function Diff({
  projectId,
  selection,
  version
}: {
  projectId: string
  selection: Selection
  /** Muda quando o arquivo muda, para ler de novo */
  version: string
}): React.JSX.Element {
  const { path, staged } = selection
  const load = useCallback(
    () => window.devforge.git.diff(projectId, path, staged),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- version só pede outra leitura
    [projectId, path, staged, version]
  )
  const { data, error } = useRemote(load, 5000)
  return (
    <section className="panel git-diff" aria-label={`Alterações de ${path}`}>
      <div className="panel-title">
        <span className="path">{path}</span>
      </div>
      <ErrorBox>{error}</ErrorBox>
      {data !== null && !error && <DiffView diff={data} />}
    </section>
  )
}

interface FileListProps {
  title: string
  files: GitFile[]
  staged: boolean
  selected: Selection | null
  busy: boolean
  onSelect: (selection: Selection) => void
  onAction: (action: GitFileAction, files: GitFile[]) => void
}

function FileList(props: FileListProps): React.JSX.Element | null {
  const { title, files, staged, selected, busy, onSelect, onAction } = props
  if (files.length === 0) return null
  const main = staged ? 'unstage' : 'stage'
  const label = staged ? 'Tirar' : 'Preparar'
  return (
    <section aria-label={title}>
      <div className="git-files-title">
        <h3>
          {title} <span>{files.length}</span>
        </h3>
        <button className="text-button" disabled={busy} onClick={() => onAction(main, files)}>
          {label} tudo
        </button>
      </div>
      <ul className="git-files">
        {files.map((file) => {
          const letter = (staged ? file.staged : file.unstaged) ?? 'M'
          const [name, ...folder] = file.path.split('/').reverse()
          return (
            <li key={file.path}>
              <button
                className="git-file"
                aria-current={selected?.path === file.path && selected.staged === staged}
                title={file.from ? `${file.from} → ${file.path}` : file.path}
                onClick={() => onSelect({ path: file.path, staged })}
              >
                <span className={`git-letter is-${letter}`} title={LETTER[letter]}>
                  {letter}
                </span>
                <span className="git-name">
                  {name}
                  {folder.length > 0 && <small>{folder.reverse().join('/')}</small>}
                </span>
              </button>
              {!staged && !file.conflicted && (
                <button
                  className="icon-button"
                  aria-label={`Descartar ${file.path}`}
                  title="Descartar"
                  disabled={busy}
                  onClick={() => onAction('discard', [file])}
                >
                  <Icon name="undo" size={15} />
                </button>
              )}
              <button
                className="icon-button"
                aria-label={`${label} ${file.path}`}
                title={staged ? 'Tirar do commit' : 'Preparar para o commit'}
                disabled={busy}
                onClick={() => onAction(main, [file])}
              >
                <Icon name={staged ? 'close' : 'plus'} size={15} />
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface ChangesProps {
  projectId: string
  status: GitStatus
  onChanged: () => Promise<void>
}

/** O que mudou na pasta e o próximo commit. */
export function Changes({ projectId, status, onChanged }: ChangesProps): React.JSX.Element {
  const [selected, setSelected] = useState<Selection | null>(null)
  const [message, setMessage] = useState('')
  const action = useAction()
  const staged = status.files.filter((file) => file.staged)
  const unstaged = status.files.filter((file) => file.unstaged)

  // O arquivo escolhido pode ter saído da lista ou trocado de lado
  const sameFile = status.files.find((file) => file.path === selected?.path)
  const current =
    selected && sameFile
      ? {
          path: selected.path,
          staged: selected.staged ? sameFile.staged !== null : sameFile.unstaged === null
        }
      : null

  const change = async (kind: GitFileAction, files: GitFile[]): Promise<void> => {
    if (kind === 'discard') {
      const [file] = files
      const question = file.untracked
        ? `Apagar "${file.path}"? O arquivo é novo e não está no Git: não dá para recuperar.`
        : `Descartar as alterações de "${file.path}"? Não dá para recuperar.`
      if (!window.confirm(question)) return
    }
    const paths = files.map((file) => file.path)
    await action.run(window.devforge.git.files(projectId, kind, paths))
    await onChanged()
  }

  const commit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (await action.run(window.devforge.git.commit(projectId, message))) setMessage('')
    await onChanged()
  }

  if (status.files.length === 0 && !status.unfinished) {
    return (
      <Empty title="Nada mudou">
        Quando você alterar um arquivo do projeto, ele aparece aqui para entrar em um commit.
      </Empty>
    )
  }
  const lists = { selected: current, busy: action.busy, onSelect: setSelected, onAction: change }
  return (
    <>
      <ErrorBox>{action.error}</ErrorBox>
      {status.unfinished && (
        <p className="notice">
          Há uma junção pela metade neste repositório. Resolva os arquivos em conflito, prepare cada
          um e faça o commit, ou desista pelo terminal com git merge --abort.
        </p>
      )}
      <div className="git-changes">
        <div className="git-side">
          <div className="git-lists">
            <FileList title="No próximo commit" files={staged} staged {...lists} />
            <FileList title="Alterações" files={unstaged} staged={false} {...lists} />
          </div>
          <form onSubmit={commit}>
            <textarea
              aria-label="Mensagem do commit"
              placeholder="O que mudou e por quê"
              rows={3}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.currentTarget.form?.requestSubmit()
                }
              }}
            />
            <button
              className="button primary"
              disabled={
                action.busy ||
                message.trim() === '' ||
                (staged.length === 0 && !status.unfinished) ||
                status.files.some((file) => file.conflicted)
              }
            >
              Fazer commit{staged.length > 0 && ` (${staged.length})`}
            </button>
            {staged.length === 0 && !status.unfinished && (
              <p className="hint">Prepare ao menos um arquivo com o botão +.</p>
            )}
          </form>
        </div>
        {current ? (
          <Diff
            key={`${current.path} ${current.staged}`}
            projectId={projectId}
            selection={current}
            version={`${sameFile?.staged}${sameFile?.unstaged}`}
          />
        ) : (
          <div className="panel git-diff">
            <Empty title="Escolha um arquivo">As linhas que mudaram aparecem aqui.</Empty>
          </div>
        )}
      </div>
    </>
  )
}
