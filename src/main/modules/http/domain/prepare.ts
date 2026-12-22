import { HTTP_BODIES, type HttpPair, type HttpRequest } from '../../../../shared/http'
import { UserError } from '../../../core/errors'

export interface PreparedRequest {
  url: string
  method: string
  headers: [string, string][]
  body: string | undefined
}

/** Troca {{nome}} pelo valor. Uma variável vazia ou que não existe é quase sempre engano. */
function fill(text: string, variables: Map<string, string>): string {
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, name: string) => {
    const value = variables.get(name)
    if (!value) throw new UserError(`A variável {{${name}}} não tem valor.`)
    return value
  })
}

function parseUrl(text: string): string {
  if (!text) throw new UserError('Escreva o endereço da requisição.')
  // "localhost:3000" sem http:// seria lido como um protocolo chamado localhost
  const complete = /^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `http://${text}`
  let url: URL
  try {
    url = new URL(complete)
  } catch {
    throw new UserError('Esse endereço não é válido. Exemplo: http://localhost:3000/pedidos')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UserError('Só dá para usar endereços http e https.')
  }
  return url.href
}

/** Junta a requisição com as variáveis e confere o que dá para conferir antes de enviar. */
export function prepareRequest(request: HttpRequest, pairs: HttpPair[]): PreparedRequest {
  const variables = new Map(pairs.map(({ name, value }) => [name.trim(), value]))
  const headers = request.headers
    .filter((header) => header.name.trim())
    .map(({ name, value }): [string, string] => [name.trim(), fill(value, variables).trim()])
  const hasBody =
    request.bodyType !== 'none' && request.method !== 'GET' && request.method !== 'HEAD'
  const type = HTTP_BODIES.find((item) => item.id === request.bodyType)?.type
  if (hasBody && type && !headers.some(([name]) => name.toLowerCase() === 'content-type')) {
    headers.push(['Content-Type', type])
  }
  return {
    url: parseUrl(fill(request.url.trim(), variables)),
    method: request.method,
    headers,
    body: hasBody ? fill(request.body, variables) : undefined
  }
}
