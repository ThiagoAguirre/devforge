import { matches } from '../../lib/search'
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

const guide: Record<AwsServiceId, [string, string]> = {
  ec2: [
    'Máquinas virtuais na nuvem. Você escolhe a capacidade e administra o sistema operacional.',
    'Exemplo: hospedar uma API em um servidor Linux. Confira o tipo da instância e o uso de CPU.'
  ],
  rds: [
    'Bancos relacionais gerenciados, como PostgreSQL e MySQL.',
    'Exemplo: guardar pedidos de uma loja. Confira o mecanismo do banco, a classe e o estado da instância.'
  ],
  lambda: [
    'Funções que executam código em resposta a eventos, sem administrar servidores.',
    'Exemplo: gerar uma miniatura quando uma imagem chega ao S3. Verifique as invocações da função.'
  ],
  s3: [
    'Armazenamento de objetos em recipientes chamados buckets.',
    'Exemplo: guardar fotos dos produtos. Confira o nome do bucket e a data de criação.'
  ]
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
  const [q, setQ] = useState('')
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
    setQ('')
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
      <details className="aws-guide" open={!overview}>
        <summary>Como funcionam os serviços da AWS?</summary>
        <p className="hint">
          A AWS fornece infraestrutura sob demanda. Escolha um perfil local para identificar a conta
          e uma região para localizar os recursos regionais. Este guia funciona offline.
        </p>
        <div className="grid">
          {(Object.keys(guide) as AwsServiceId[]).map((id) => (
            <article className="card" key={id}>
              <h2>{SERVICE_LABEL[id]}</h2>
              <p>{guide[id][0]}</p>
              <p>{guide[id][1]}</p>
            </article>
          ))}
        </div>
      </details>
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
            disabled={action.busy}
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
            disabled={action.busy}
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
      <ErrorBox>{action.error ?? saved.error ?? profiles.error}</ErrorBox>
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
          <input
            className="tool-filter"
            aria-label="Filtrar recursos AWS"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por produto, nome, identificador ou estado"
          />
          <section className="grid" aria-label="Recursos">
            {overview.services
              .map((service) => ({
                ...service,
                resources: service.resources.filter((resource) =>
                  matches(
                    q,
                    SERVICE_LABEL[service.id],
                    resource.name,
                    resource.id,
                    resource.state,
                    resource.detail
                  )
                )
              }))
              .map((service) => (
                <article key={service.id} className="card">
                  <h2>{SERVICE_LABEL[service.id]}</h2>
                  <p>{guide[service.id][0]}</p>
                  {service.problem && <p>{service.problem}</p>}
                  {!service.problem && service.resources.length === 0 && (
                    <p>{q ? 'Nenhum recurso corresponde à busca.' : 'Nenhum recurso listado.'}</p>
                  )}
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
                  <p>A consulta ao AWS Cost Explorer pode gerar cobrança.</p>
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
