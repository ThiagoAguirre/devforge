import type { HttpPair, HttpRequest, HttpResponse } from '../../../../shared/http'
import { UserError } from '../../../core/errors'
import { prepareRequest } from '../domain/prepare'

const TIMEOUT_MS = 60_000
const MAX_BYTES = 2 * 1024 * 1024

function explain(error: unknown): UserError {
  if (error instanceof UserError) return error
  const { name, message, cause } = error as Error & { cause?: { code?: string; message?: string } }
  const code = cause?.code ?? ''
  if (name === 'TimeoutError') return new UserError('O servidor não respondeu em 60 segundos.')
  if (code === 'ECONNREFUSED') {
    return new UserError('Conexão recusada. O servidor está rodando nesse endereço?')
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new UserError('Não encontrei esse servidor. Confira o endereço.')
  }
  if (/CERT|SIGNATURE|ALTNAME/.test(code)) {
    return new UserError('O certificado HTTPS desse servidor não é reconhecido.')
  }
  if (/header/i.test(message)) {
    return new UserError('Um dos cabeçalhos tem um nome ou valor que o HTTP não aceita.')
  }
  return new UserError(cause?.message || message || 'A requisição falhou.')
}

/** Lê até o limite e larga o resto, para uma resposta enorme não travar o app. */
async function readBody(response: Response): Promise<{ data: Buffer; truncated: boolean }> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk)
    size += chunk.length
    if (size > MAX_BYTES) break // sair do laço também cancela o download
  }
  return { data: Buffer.concat(chunks).subarray(0, MAX_BYTES), truncated: size > MAX_BYTES }
}

function decode(data: Buffer, contentType: string): string | null {
  if (data.includes(0)) return null
  const charset = /charset="?([\w-]+)/i.exec(contentType)?.[1] ?? 'utf-8'
  try {
    return new TextDecoder(charset).decode(data)
  } catch {
    return data.toString('utf8') // nome de codificação que não existe
  }
}

export async function sendHttp(
  request: HttpRequest,
  variables: HttpPair[],
  signal: AbortSignal
): Promise<HttpResponse> {
  const { url, ...options } = prepareRequest(request, variables)
  const startedAt = performance.now()
  try {
    const response = await fetch(url, {
      ...options,
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)])
    })
    const { data, truncated } = await readBody(response)
    return {
      url: response.url,
      status: response.status,
      statusText: response.statusText,
      durationMs: Math.round(performance.now() - startedAt),
      bytes: data.length,
      headers: [...response.headers].map(([name, value]) => ({ name, value })),
      body: decode(data, response.headers.get('content-type') ?? ''),
      truncated
    }
  } catch (error) {
    throw explain(error)
  }
}
