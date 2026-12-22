import { useState, type FormEvent } from 'react'
import {
  MIN_BACKUP_PASSWORD,
  type BackupCount,
  type BackupSummary,
  type ChosenBackup
} from '@shared/app-backup'
import { ErrorBox } from '../components/ui'
import { useAction } from '../lib/remote'

const PARTS: { key: keyof BackupSummary; label: string }[] = [
  { key: 'projects', label: 'Projetos' },
  { key: 'connections', label: 'Conexões' },
  { key: 'diagrams', label: 'Diagramas' },
  { key: 'favorites', label: 'Consultas favoritas' },
  { key: 'requests', label: 'Requisições HTTP' }
]

function Export(): React.JSX.Element {
  const [sealed, setSealed] = useState(true)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const action = useAction()
  const different = sealed && repeat !== '' && repeat !== password

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    setSaved(null)
    const result = await action.run(window.devforge.appBackup.save(sealed ? password : null))
    if (!result?.value) return
    setSaved(result.value)
    setPassword('')
    setRepeat('')
  }

  return (
    <form className="card backup" onSubmit={submit}>
      <h2>Exportar</h2>
      <p>
        Projetos, conexões, diagramas, favoritas e preferências em um arquivo. As pastas dos
        projetos não entram.
      </p>
      <label className="check">
        <input type="radio" name="sealed" checked={sealed} onChange={() => setSealed(true)} />
        <span>
          <strong>Com senha</strong>
          Inclui as senhas das conexões e as requisições HTTP, tudo cifrado.
        </span>
      </label>
      <label className="check">
        <input type="radio" name="sealed" checked={!sealed} onChange={() => setSealed(false)} />
        <span>
          <strong>Sem senha</strong>
          Deixa de fora as senhas das conexões e as requisições HTTP. Os endereços dos servidores
          entram.
        </span>
      </label>
      {sealed && (
        <div className="field-pair">
          <label className="field">
            Senha do arquivo
            <input
              type="password"
              required
              minLength={MIN_BACKUP_PASSWORD}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <label className="field">
            Repita a senha
            <input
              type="password"
              required
              autoComplete="new-password"
              value={repeat}
              onChange={(event) => setRepeat(event.target.value)}
            />
          </label>
        </div>
      )}
      {sealed && (
        <p className="hint">
          Use pelo menos {MIN_BACKUP_PASSWORD} caracteres. Sem a senha, ninguém abre o arquivo, nem
          você.
        </p>
      )}
      <ErrorBox>{different ? 'As duas senhas estão diferentes.' : action.error}</ErrorBox>
      <div className="toolbar">
        <button
          className="button primary"
          disabled={action.busy || (sealed && (different || password === ''))}
        >
          {action.busy ? 'Salvando…' : 'Salvar arquivo'}
        </button>
        {saved && <span className="hint">Salvo em {saved}</span>}
      </div>
    </form>
  )
}

function Import(): React.JSX.Element {
  const [chosen, setChosen] = useState<ChosenBackup | null>(null)
  const [password, setPassword] = useState('')
  const [summary, setSummary] = useState<BackupSummary | null>(null)
  const [replace, setReplace] = useState(false)
  const [done, setDone] = useState(false)
  const action = useAction()

  const preview = async (secret: string | null): Promise<void> => {
    const result = await action.run(window.devforge.appBackup.preview(secret))
    if (result) setSummary(result.value)
  }

  const choose = async (): Promise<void> => {
    const result = await action.run(window.devforge.appBackup.choose())
    if (!result?.value) return
    setChosen(result.value)
    setSummary(null)
    setPassword('')
    setReplace(false)
    setDone(false)
    if (!result.value.sealed) await preview(null)
  }

  const restore = async (): Promise<void> => {
    if (!(await action.run(window.devforge.appBackup.restore(replace)))) return
    setDone(true)
    setChosen(null)
    setSummary(null)
  }

  const repeated = summary && PARTS.some(({ key }) => (summary[key] as BackupCount).existing > 0)

  return (
    <section className="card backup" aria-label="Importar">
      <h2>Importar</h2>
      <p>Junta o que está no arquivo com o que você já tem. Nada daqui é apagado.</p>
      {chosen && (
        <p>
          <strong>{chosen.file}</strong>, de{' '}
          {new Date(chosen.createdAt).toLocaleString('pt-BR', {
            dateStyle: 'short',
            timeStyle: 'short'
          })}
        </p>
      )}
      {chosen?.sealed && !summary && (
        <form
          className="toolbar"
          onSubmit={(event) => {
            event.preventDefault()
            void preview(password)
          }}
        >
          <input
            type="password"
            aria-label="Senha do arquivo"
            placeholder="Senha do arquivo"
            required
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button className="button primary" disabled={action.busy}>
            {action.busy ? 'Abrindo…' : 'Abrir'}
          </button>
        </form>
      )}
      {summary && (
        <>
          <dl className="backup-parts">
            {PARTS.map(({ key, label }) => {
              const { total, existing } = summary[key] as BackupCount
              return (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>
                    {total}
                    {existing > 0 && <small> · {existing} já aqui</small>}
                  </dd>
                </div>
              )
            })}
          </dl>
          <p className="hint">
            {summary.passwords > 0
              ? `${summary.passwords === 1 ? 'Uma senha será guardada' : `${summary.passwords} senhas serão guardadas`} no cofre deste computador.`
              : 'O arquivo não tem senhas. Digite a de cada conexão em Editar.'}
          </p>
          {summary.missingFolders.length > 0 && (
            <p className="notice">
              {summary.missingFolders.length === 1
                ? 'Esta pasta não existe neste computador'
                : 'Estas pastas não existem neste computador'}
              : {summary.missingFolders.slice(0, 5).join(', ')}
              {summary.missingFolders.length > 5 && ` e mais ${summary.missingFolders.length - 5}`}.
              Depois de importar, abra o projeto e escolha a pasta certa.
            </p>
          )}
          {repeated && (
            <label className="check">
              <input
                type="checkbox"
                checked={replace}
                onChange={(event) => setReplace(event.target.checked)}
              />
              <span>Trocar o que já existe aqui pelo que está no arquivo</span>
            </label>
          )}
        </>
      )}
      <ErrorBox>{action.error}</ErrorBox>
      <div className="toolbar">
        {summary && (
          <button className="button primary" disabled={action.busy} onClick={() => void restore()}>
            Importar
          </button>
        )}
        <button className="button" disabled={action.busy} onClick={() => void choose()}>
          {chosen ? 'Escolher outro' : 'Escolher arquivo'}
        </button>
        {done && <span className="hint">Pronto. Tudo já está na tela inicial.</span>}
      </div>
    </section>
  )
}

/** O que a pessoa guardou no app, em um arquivo. */
export function BackupModule(): React.JSX.Element {
  return (
    <div className="grid">
      <Export />
      <Import />
    </div>
  )
}
