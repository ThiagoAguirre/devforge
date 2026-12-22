export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
export type HttpMethod = (typeof HTTP_METHODS)[number]

export const HTTP_BODIES = [
  { id: 'none', label: 'Sem corpo', type: null },
  { id: 'json', label: 'JSON', type: 'application/json' },
  { id: 'form', label: 'Formulário', type: 'application/x-www-form-urlencoded' },
  { id: 'text', label: 'Texto', type: 'text/plain' }
] as const
export type HttpBody = (typeof HTTP_BODIES)[number]['id']

export interface HttpPair {
  name: string
  value: string
}

export interface HttpRequest {
  id: string
  name: string
  method: HttpMethod
  /** Aceita {{variável}}, como os cabeçalhos e o corpo */
  url: string
  headers: HttpPair[]
  bodyType: HttpBody
  body: string
}

export interface HttpCollection {
  requests: HttpRequest[]
  variables: HttpPair[]
}

export interface SavedHttpCollection extends HttpCollection {
  /** false quando este computador não tem cofre: a lista vale só até fechar o app */
  saved: boolean
}

export interface HttpResponse {
  /** Endereço final, depois dos redirecionamentos */
  url: string
  status: number
  statusText: string
  durationMs: number
  bytes: number
  headers: HttpPair[]
  /** null quando o conteúdo não é texto */
  body: string | null
  truncated: boolean
}
