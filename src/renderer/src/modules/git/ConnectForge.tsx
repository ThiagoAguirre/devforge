import { useState, type FormEvent } from 'react'
import { FORGES, type ForgeProvider } from '@shared/forge'
import { ErrorBox } from '../../components/ui'
import { useAction } from '../../lib/remote'

const TOKEN_PAGE: Record<ForgeProvider, (host: string) => string> = {
  github: (host) => `https://${host}/settings/tokens/new?scopes=repo&description=DevForge`,
  gitlab: (host) =>
    `https://${host}/-/user_settings/personal_access_tokens?name=DevForge&scopes=api`
}

interface ConnectForgeProps {
  host: string
  /** null quando o nome do servidor não diz qual é */
  provider: ForgeProvider | null
  onConnected: () => Promise<void>
}

/** Conecta uma conta com um token criado no site. */
export function ConnectForge(props: ConnectForgeProps): React.JSX.Element {
  const { host, onConnected } = props
  const [provider, setProvider] = useState<ForgeProvider>(props.provider ?? 'gitlab')
  const [token, setToken] = useState('')
  const action = useAction()

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (await action.run(window.devforge.forge.connect(host, provider, token))) {
      setToken('')
      await onConnected()
    }
  }

  return (
    <form className="card forge-connect" onSubmit={submit}>
      <h2>Conectar com {host}</h2>
      <p>
        O token é uma chave que você cria no site para o DevForge ver e abrir{' '}
        {FORGES.find((item) => item.id === provider)!.pulls.toLowerCase()} em seu nome.
      </p>
      {props.provider === null && (
        <label className="field">
          Tipo do servidor
          <select
            value={provider}
            onChange={(event) => setProvider(event.target.value as ForgeProvider)}
          >
            {FORGES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <ol>
        <li>
          <a href={TOKEN_PAGE[provider](host)} target="_blank" rel="noreferrer">
            Abra a página de tokens
          </a>
          . A permissão <code>{provider === 'github' ? 'repo' : 'api'}</code> já vem marcada.
        </li>
        <li>Escolha uma validade, crie o token e copie.</li>
        <li>Cole aqui:</li>
      </ol>
      <label className="field">
        Token
        <input
          type="password"
          required
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(event) => setToken(event.target.value)}
        />
      </label>
      <ErrorBox>{action.error}</ErrorBox>
      <div className="toolbar">
        <button className="button primary" disabled={action.busy || token.trim() === ''}>
          {action.busy ? 'Conferindo…' : 'Conectar'}
        </button>
      </div>
      <p className="hint">
        O token fica cifrado neste computador e só é enviado para {host}. Baixar e enviar commits
        continua usando o login do seu Git.
      </p>
    </form>
  )
}
