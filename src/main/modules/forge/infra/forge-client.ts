import { UserError } from '../../../core/errors'

const TIMEOUT_MS = 20_000

export class ForgeError extends UserError {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message)
  }
}

function explain(status: number, detail: string): string {
  if (status === 401) return 'O token não é aceito: ele venceu, foi apagado ou está incompleto.'
  if (status === 403 && /rate limit/i.test(detail)) {
    return 'O limite de consultas do servidor acabou. Tente de novo em alguns minutos.'
  }
  if (status === 403) return 'O token não tem permissão para isso. Crie outro com mais acesso.'
  if (status === 404)
    return 'Não encontrei este repositório com a sua conta. O token tem acesso a ele?'
  if (status >= 500) return 'O servidor está com problemas. Tente de novo em instantes.'
  return detail || `O servidor respondeu com o erro ${status}.`
}

function detailOf(body: unknown): string {
  const { message, error, errors } = (body ?? {}) as {
    message?: unknown
    error?: unknown
    errors?: { message?: string }[]
  }
  // O GitHub põe o motivo de verdade na lista, e o GitLab manda uma lista em message
  const inner = Array.isArray(errors) ? errors.map((item) => item?.message).filter(Boolean) : []
  if (inner.length > 0) return inner.join(' ')
  if (Array.isArray(message)) return message.join(' ')
  if (typeof message === 'string') return message
  return typeof error === 'string' ? error : ''
}

/** Pedidos para um servidor só. O token nunca vai para outro endereço. */
export function createClient(base: string, headers: Record<string, string>) {
  return async function request<T>(
    path: string,
    options: { method?: string; body?: unknown } = {}
  ): Promise<T> {
    let response: Response
    try {
      response = await fetch(base + path, {
        method: options.method ?? 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'DevForge',
          ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
          ...headers
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        // Seguir um redirecionamento poderia levar o token para outro lugar
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') {
        throw new UserError('O servidor demorou demais para responder.')
      }
      throw new UserError('Não consegui falar com o servidor. Confira a internet e o endereço.')
    }
    if (response.status >= 300 && response.status < 400) {
      throw new ForgeError(
        'O repositório mudou de endereço. Atualize o remoto pelo terminal, com git remote set-url.',
        response.status
      )
    }
    const body = await response.json().catch(() => null)
    if (!response.ok) {
      throw new ForgeError(explain(response.status, detailOf(body)), response.status)
    }
    if (body === null) throw new UserError('Este servidor não respondeu como um GitHub ou GitLab.')
    return body as T
  }
}

export type Client = ReturnType<typeof createClient>
