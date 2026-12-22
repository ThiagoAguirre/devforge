import type { ReactNode } from 'react'
import type { SslMode } from '@shared/database'
import { KAFKA_LOGINS, type KafkaLogin, type KafkaServer } from '@shared/kafka'

interface KafkaFieldsetProps {
  value: KafkaServer
  onChange: (value: KafkaServer) => void
  /** Aparece só quando o login escolhido usa senha */
  passwordField: ReactNode
}

export function KafkaFieldset(props: KafkaFieldsetProps): React.JSX.Element {
  const { value, onChange, passwordField } = props
  const set = (change: Partial<KafkaServer>): void => onChange({ ...value, ...change })
  return (
    <>
      <label className="field">
        Brokers
        <input
          required
          value={value.brokers}
          spellCheck={false}
          onChange={(event) => set({ brokers: event.target.value })}
        />
        <span>Separe vários com vírgula.</span>
      </label>
      <div className="field-pair">
        <label className="field">
          Login
          <select
            value={value.login}
            onChange={(event) => set({ login: event.target.value as KafkaLogin })}
          >
            {KAFKA_LOGINS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          TLS
          <select
            value={value.ssl}
            onChange={(event) => set({ ssl: event.target.value as SslMode })}
          >
            <option value="off">Desligado</option>
            <option value="verify">Ligado</option>
            <option value="insecure">Ligado, sem verificar o certificado</option>
          </select>
        </label>
        {value.login !== 'none' && (
          <>
            <label className="field">
              Usuário
              <input
                required
                value={value.user}
                spellCheck={false}
                onChange={(event) => set({ user: event.target.value })}
              />
            </label>
            {passwordField}
          </>
        )}
      </div>
      {value.login === 'PLAIN' && value.ssl === 'off' && (
        <p className="notice">Sem TLS, o login PLAIN envia a senha aberta pela rede.</p>
      )}
    </>
  )
}
