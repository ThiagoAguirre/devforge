import type { AiQuestion } from '../../../../shared/ai'
import type { DatabaseConnection } from '../../../../shared/connections'
import type { SchemaTable } from '../../../../shared/database'
import type { ProjectOverview } from '../../../../shared/types'

const MAX_TABLES = 200
const KIND_LABEL = { postgres: 'PostgreSQL', mysql: 'MySQL', mongo: 'MongoDB' }

function describeProject({ project, stacks, database, docker, ...rest }: ProjectOverview): string {
  const services = docker.services.map((service) => `${service.name} (${service.state})`)
  return [
    `Projeto: ${project.name}`,
    project.description && `Descrição: ${project.description}`,
    stacks.length > 0 && `Stack: ${stacks.join(', ')}`,
    database && `Banco: ${database.label} (${database.state})`,
    services.length > 0 && `Serviços do Docker Compose: ${services.join(', ')}`,
    rest.architecture && `Arquitetura: ${rest.architecture.label}, ${rest.architecture.detail}`,
    rest.environments.length > 0 && `Ambientes: ${rest.environments.map((e) => e.name).join(', ')}`
  ]
    .filter(Boolean)
    .join('\n')
}

const describeTables = (tables: SchemaTable[]): string =>
  tables
    .slice(0, MAX_TABLES)
    .map((t) => `${t.schema}.${t.name}(${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')})`)
    .join('\n')

export function chatPrompt(question: AiQuestion, overview: ProjectOverview): string {
  const history = question.history.map((h) => `Pergunta: ${h.question}\nResposta: ${h.answer}`)
  return `Você responde perguntas sobre o projeto que está na pasta atual.
Responda em português, direto, em texto simples. Leia os arquivos do projeto quando precisar e cite os caminhos que usou.
Não altere nada. Não leia arquivos .env nem outros que guardem senhas.

${describeProject(overview)}
${history.length > 0 ? `\nConversa até aqui:\n${history.join('\n\n')}\n` : ''}
Pergunta: ${question.text}
`
}

export function queryPrompt(
  text: string,
  connection: DatabaseConnection,
  tables: SchemaTable[]
): string {
  const format =
    connection.kind === 'mongo'
      ? 'um JSON com "collection" e "filter" (opcionais: "projection", "sort"), ou "collection" e "pipeline"'
      : `um único comando SQL para ${KIND_LABEL[connection.kind]}`
  return `Escreva ${format} para o pedido abaixo.
Use só as tabelas e colunas listadas. Prefira leitura; só altere dados se o pedido disser isso claramente.
Responda apenas com o código, sem explicação e sem cercas de código.

Tabelas:
${describeTables(tables) || '(nenhuma)'}

Pedido: ${text}
`
}

/** Tira as cercas de código que o modelo às vezes põe mesmo quando se pede para não pôr. */
export function onlyCode(answer: string): string {
  const fenced = /```\w*\n([\s\S]*?)```/.exec(answer)
  return (fenced?.[1] ?? answer).trim()
}
