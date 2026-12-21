import { useCallback, useState } from 'react'
import type {
  AwsMetric,
  AwsMetricTarget,
  AwsOverview,
  AwsServiceId,
  AwsSettings,
  CostReport
} from '@shared/aws'
import { LineChart } from '../../components/LineChart'
import { Empty, ErrorBox } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'

const SERVICE_LABEL: Record<AwsServiceId, string> = {
  ec2: 'Servidores (EC2)',
  rds: 'Bancos (RDS)',
  lambda: 'Funções (Lambda)',
  s3: 'Arquivos (S3)'
}

const REGIONS = [
  'sa-east-1',
  'us-east-1',
  'us-east-2',
  'us-west-1',
  'us-west-2',
  'ca-central-1',
  'eu-west-1',
  'eu-west-2',
  'eu-central-1',
  'ap-southeast-1',
  'ap-southeast-2',
  'ap-northeast-1'
]

export function AwsModule({ projectId }: { projectId: string }): React.JSX.Element {
  const api = window.devforge.aws
  const saved = useRemote(useCallback(() => api.settings(projectId), [api, projectId]))
  const profiles = useRemote(useCallback(() => api.profiles(), [api]))
  const [changed, setChanged] = useState<AwsSettings | null>(null)
  const [overview, setOverview] = useState<AwsOverview | null>(null)
  const [metric, setMetric] = useState<{ name: string; data: AwsMetric } | null>(null)
  const [costs, setCosts] = useState<CostReport | null>(null)
  const action = useAction()
  const settings = changed ?? saved.data

  const change = (part: Partial<AwsSettings>): void => {
    if (!settings) return
    setChanged({ ...settings, ...part })
    // Os dados na tela são da conta anterior
    setOverview(null)
    setMetric(null)
    setCosts(null)
  }

  const load = async (): Promise<void> => {
    if (!settings) return
    const result = await action.run(api.overview(projectId, settings))
    if (result) setOverview(result.value)
  }

  const showMetric = async (target: AwsMetricTarget, name: string): Promise<void> => {
    const result = await action.run(api.metric(projectId, target))
    if (result) setMetric({ name, data: result.value })
  }

  const loadCosts = async (): Promise<void> => {
    const result = await action.run(api.costs(projectId))
    if (result) setCosts(result.value)
  }

  const money = (value: number): string =>
    value.toLocaleString('pt-BR', { style: 'currency', currency: costs?.currency ?? 'USD' })

  return (
    <>
      <form
        className="toolbar"
        onSubmit={(event) => {
          event.preventDefault()
          void load()
        }}
      >
        <label className="inline-field">
          Perfil
          <select
            value={settings?.profile ?? ''}
            onChange={(event) => change({ profile: event.target.value })}
          >
            <option value="">Padrão do computador</option>
            {profiles.data?.map((profile) => (
              <option key={profile}>{profile}</option>
            ))}
          </select>
        </label>
        <label className="inline-field">
          Região
          <select
            value={settings?.region ?? ''}
            onChange={(event) => change({ region: event.target.value })}
          >
            {REGIONS.map((region) => (
              <option key={region}>{region}</option>
            ))}
          </select>
        </label>
        <button className="button small accent" disabled={action.busy || !settings}>
          {action.busy ? 'Aguarde…' : overview ? 'Atualizar' : 'Conectar'}
        </button>
      </form>
      <ErrorBox>{action.error ?? saved.error}</ErrorBox>
      {!overview && !action.error && (
        <Empty title="Veja o que está rodando na sua conta">
          Uso as credenciais que já estão neste computador (AWS CLI ou SSO). O app só lê e não
          guarda nenhuma chave.
        </Empty>
      )}
      {overview && (
        <>
          <p className="path">
            Conta {overview.account} · {overview.identity}
          </p>
          {metric &&
            (metric.data.points.length > 0 ? (
              <section aria-label={`Métrica de ${metric.name}`}>
                <h2>{metric.name}</h2>
                <LineChart {...metric.data} />
              </section>
            ) : (
              <p className="notice">{metric.name} não teve nenhuma medição nas últimas 24 horas.</p>
            ))}
          <section className="grid" aria-label="Recursos">
            {overview.services.map((service) => (
              <article key={service.id} className="card">
                <h2>{SERVICE_LABEL[service.id]}</h2>
                {service.problem && <p>{service.problem}</p>}
                {!service.problem && service.resources.length === 0 && <p>Nenhum nesta região.</p>}
                <ul className="resources">
                  {service.resources.map((resource) => (
                    <li key={resource.id}>
                      <div className="grow">
                        <strong>{resource.name}</strong>
                        <span className="path">
                          {[resource.state, resource.detail].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      {service.id !== 's3' && (
                        <button
                          className="text-button"
                          disabled={action.busy}
                          aria-label={`Ver métrica de ${resource.name}`}
                          onClick={() =>
                            showMetric(
                              {
                                service: service.id as AwsMetricTarget['service'],
                                id: resource.id
                              },
                              resource.name
                            )
                          }
                        >
                          Métrica
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
            <article className="card">
              <h2>Custo do mês{costs && `: ${money(costs.total)}`}</h2>
              {!costs && (
                <>
                  <p>A AWS cobra US$ 0,01 por esta consulta.</p>
                  <button className="button small" disabled={action.busy} onClick={loadCosts}>
                    Consultar custo
                  </button>
                </>
              )}
              {costs && costs.services.length === 0 && <p>Nenhum gasto neste mês até agora.</p>}
              <ul className="facts">
                {costs?.services.map((service) => (
                  <li key={service.name}>
                    <span>{service.name}</span>
                    <span>{money(service.amount)}</span>
                  </li>
                ))}
              </ul>
            </article>
          </section>
        </>
      )}
    </>
  )
}
