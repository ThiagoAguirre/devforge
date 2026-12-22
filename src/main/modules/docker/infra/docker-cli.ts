import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { UserError } from '../../../core/errors'

const run = promisify(execFile)

export function explainDocker(error: unknown): string {
  const { code, killed, stderr } = error as { code?: unknown; killed?: boolean; stderr?: string }
  if (code === 'ENOENT') return 'O Docker não está instalado'
  if (/permission denied|access is denied/i.test(stderr ?? ''))
    return 'Acesso negado ao Docker. Confira as permissões do motor e o contexto ativo'
  if (killed) return 'O Docker demorou para responder'
  if (/cannot connect|failed to connect|error during connect|daemon running/i.test(stderr ?? '')) {
    return 'O Docker não está rodando'
  }
  return stderr?.trim().split('\n').pop() || 'Não consegui consultar o Docker'
}

export async function docker(
  args: string[],
  options: { cwd?: string; timeout?: number } = {}
): Promise<{ stdout: string; stderr: string }> {
  return run('docker', args, {
    cwd: options.cwd,
    timeout: options.timeout ?? 8000,
    maxBuffer: 20 * 1024 * 1024,
    windowsHide: true
  })
}

/** Igual a `docker`, mas com erro pronto para a tela. */
export async function dockerOrFail(...args: Parameters<typeof docker>): Promise<string> {
  try {
    return (await docker(...args)).stdout
  } catch (error) {
    throw new UserError(`${explainDocker(error)}.`)
  }
}

/** O Docker devolve uma lista JSON ou um objeto por linha, conforme o comando e a versão. */
export function parseJsonLines<T>(output: string): T[] {
  const text = output.trim()
  if (!text) return []
  return text.startsWith('[') ? JSON.parse(text) : text.split('\n').map((line) => JSON.parse(line))
}
