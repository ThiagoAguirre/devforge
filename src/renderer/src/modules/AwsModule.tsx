import { useCallback, useState } from 'react'
import type {
  AwsMeasured,
  AwsMetric,
  AwsMetricTarget,
  AwsServiceId,
  AwsSettings,
  CostReport
} from '@shared/aws'
import { LineChart } from '../components/LineChart'
import { AwsFieldset } from '../components/AwsFieldset'
import { Empty, ErrorBox } from '../components/ui'
import { useAction, useRemote } from '../lib/remote'
import { matches } from '../lib/search'
import { AwsLogs } from './AwsLogs'
import { ServiceIcon } from './architecture/ServiceIcon'

const SERVICE_LABEL: Record<AwsServiceId, string> = {
  ec2: 'Servidores (EC2)',
  ecs: 'Containers (ECS)',
  lambda: 'Funções (Lambda)',
  rds: 'Bancos (RDS)',
  dynamodb: 'Tabelas (DynamoDB)',
  s3: 'Arquivos (S3)',
  sqs: 'Filas (SQS)',
  sns: 'Tópicos (SNS)',
  apigateway: 'APIs (API Gateway)',
  cloudfront: 'Sites (CloudFront)',
  logs: 'Logs (CloudWatch)'
}

/** Nome do ícone, quando é diferente do nome do serviço */
const SERVICE_ICON: Partial<Record<AwsServiceId, string>> = {
  apigateway: 'api-gateway',
  logs: 'cloudwatch'
}

const isMeasured = (id: AwsServiceId): id is AwsMeasured => id !== 's3' && id !== 'logs'

/** AWS de um projeto: a pessoa escolhe perfil e região aqui mesmo. */
export function AwsModule({ projectId }: { projectId: string }): React.JSX.Element {
  const api = window.devforge.aws
  const saved = useRemote(useCallback(() => api.settings(projectId), [api, projectId]))
  const [changed, setChanged] = useState<AwsSettings | null>(null)
  const [connected, setConnected] = useState<AwsSettings | null>(null)
  const settings = changed ?? saved.data

  return (
    <>
      <ErrorBox>{saved.error}</ErrorBox>
      {settings && (
        <form
          className="toolbar"
          onSubmit={(event) => {
            event.preventDefault()
            setConnected(settings)
          }}
        >
          <AwsFieldset
            className="inline-field"
            value={settings}
            onChange={(value) => {
              setChanged(value)
              setConnected(null)
            }}
          />
          {!connected && <button className="button small accent">Conectar</button>}
        </form>
      )}
      {connected ? (
        <AwsAccount settings={connected} projectId={projectId} />
      ) : (
        <Empty title="Veja o que está rodando na sua conta">
          Uso as credenciais que já estão neste computador (AWS CLI ou SSO). O app só lê e não
          guarda nenhuma chave.
        </Empty>
      )}
    </>
  )
}

interface AwsAccountProps {
  settings: AwsSettings
  projectId: string | null
}

export function AwsAccount({ settings, projectId }: AwsAccountProps): React.JSX.Element {
  const api = window.devforge.aws
  // Campos soltos: o objeto pode ser recriado a cada desenho da tela
  const { profile, region } = settings
  const {
    data: overview,
    error,
    loading,
    reload
  } = useRemote(
    useCallback(
      () => api.overview({ profile, region }, projectId),
      [api, profile, region, projectId]
    )
  )
  const [metric, setMetric] = useState<{ name: string; data: AwsMetric } | null>(null)
  const [logGroup, setLogGroup] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [costs, setCosts] = useState<CostReport | null>(null)
  const action = useAction()

  const showMetric = async (target: AwsMetricTarget, name: string): Promise<void> => {
    const result = await action.run(api.metric({ profile, region }, target))
    if (!result) return
    setLogGroup(null)
    setMetric({ name, data: result.value })
  }

  const loadCosts = async (): Promise<void> => {
    const result = await action.run(api.costs({ profile, region }))
    if (result) setCosts(result.value)
  }

  const money = (value: number): string =>
    value.toLocaleString('pt-BR', { style: 'currency', currency: costs?.currency ?? 'USD' })

  const services = (overview?.services ?? []).map((service) => ({
    ...service,
    resources: service.resources.filter((item) => matches(search, item.name, item.detail))
  }))
  const shown = services.filter((service) => service.problem || service.resources.length > 0)
  const empty = services.filter((service) => !shown.includes(service))

  return (
    <>
      <ErrorBox>{action.error ?? error}</ErrorBox>
      <div className="toolbar">
        <span className="path">
          {overview ? `Conta ${overview.account} · ${overview.identity}` : loading && 'Conectando…'}
        </span>
        {overview && (
          <input
            type="search"
            aria-label="Buscar recursos"
            placeholder="Buscar recurso"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
        <button className="button small" disabled={loading} onClick={reload}>
          {error ? 'Tentar de novo' : 'Atualizar'}
        </button>
      </div>
      {overview && (
        <>
          {metric &&
            (metric.data.points.length > 0 ? (
              <section aria-label={`Métrica de ${metric.name}`}>
                <h2>{metric.name}</h2>
                <LineChart {...metric.data} />
              </section>
            ) : (
              <p className="notice">{metric.name} não teve nenhuma medição nas últimas 24 horas.</p>
            ))}
          {logGroup && (
            <AwsLogs
              key={logGroup}
              settings={settings}
              group={logGroup}
              onClose={() => setLogGroup(null)}
            />
          )}
          <section className="grid" aria-label="Recursos">
            {shown.map((service) => (
              <article key={service.id} className="card">
                <h2 className="with-icon">
                  <ServiceIcon
                    kind="external"
                    label=""
                    service={SERVICE_ICON[service.id] ?? service.id}
                    size={28}
                  />
                  {SERVICE_LABEL[service.id]}
                </h2>
                {service.problem && <p>{service.problem}</p>}
                <ul className="resources">
                  {service.resources.map((resource) => (
                    <li key={resource.id}>
                      <div className="grow">
                        <strong>{resource.name}</strong>
                        <span className="path">
                          {[resource.state, resource.detail].filter(Boolean).join(' · ')}
                        </span>
                      </div>
                      {resource.logGroup && (
                        <button
                          className="text-button"
                          aria-label={`Ver logs de ${resource.name}`}
                          onClick={() => {
                            setMetric(null)
                            setLogGroup(resource.logGroup!)
                          }}
                        >
                          Logs
                        </button>
                      )}
                      {isMeasured(service.id) && (
                        <button
                          className="text-button"
                          disabled={action.busy}
                          aria-label={`Ver métrica de ${resource.name}`}
                          onClick={() =>
                            showMetric(
                              {
                                service: service.id as AwsMeasured,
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
          {empty.length > 0 && (
            <p className="hint">
              {search ? 'Nada encontrado em: ' : 'Nenhum recurso nesta região em: '}
              {empty.map((service) => SERVICE_LABEL[service.id]).join(', ')}.
            </p>
          )}
        </>
      )}
    </>
  )
}
