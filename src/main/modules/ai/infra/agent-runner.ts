import { spawn, type ChildProcess } from 'node:child_process'
import type { AgentId } from '../../../../shared/types'
import { UserError } from '../../../core/errors'

const TIMEOUT_MS = 5 * 60_000
const MAX_OUTPUT = 200_000

// Comandos fixos. O texto da pessoa vai pela entrada padrão, nunca pela linha de comando.
// Os dois agentes ficam só com leitura: não editam arquivos nem rodam comandos que alterem algo.
const COMMANDS: Record<AgentId, string> = {
  claude:
    'claude -p --tools "Read,Grep,Glob" --strict-mcp-config --disallowedTools "Read(./**/.env)" "Read(./**/.env.*)"',
  codex: 'codex exec --sandbox read-only --skip-git-repo-check --color never -'
}

function stop(child: ChildProcess): void {
  if (!child.pid) return
  if (process.platform === 'win32') {
    // O processo filho é o cmd.exe; /T encerra também o agente que ele abriu
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      // já tinha terminado
    }
  }
}

export function askAgent(
  agent: AgentId,
  prompt: string,
  cwd: string,
  signal: AbortSignal
): Promise<string> {
  const windows = process.platform === 'win32'
  const child = windows
    ? spawn('cmd.exe', ['/d', '/s', '/c', `"${COMMANDS[agent]}"`], {
        cwd,
        windowsHide: true,
        windowsVerbatimArguments: true
      })
    : // Shell de login, para achar o agente no PATH do nvm e similares
      spawn(process.env.SHELL || '/bin/bash', ['-i', '-l', '-c', COMMANDS[agent]], {
        cwd,
        detached: true
      })

  return new Promise((done, fail) => {
    let output = ''
    let errors = ''
    let timedOut = false
    const cancel = (): void => stop(child)
    const timer = setTimeout(() => {
      timedOut = true
      cancel()
    }, TIMEOUT_MS)
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()

    child.stdout.setEncoding('utf8').on('data', (data: string) => {
      output = (output + data).slice(0, MAX_OUTPUT)
    })
    child.stderr.setEncoding('utf8').on('data', (data: string) => {
      errors = (errors + data).slice(-4000)
    })
    child.on('error', (error) => fail(new UserError(`Não consegui abrir o agente: ${error}`)))
    child.on('close', (code) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (timedOut) return fail(new UserError('O agente passou de 5 minutos e foi encerrado.'))
      if (code === 0 && output.trim()) return done(output.trim())
      const reason = (output.trim() || errors.trim()).slice(-600)
      fail(new UserError(`O agente não respondeu. ${reason || `Código de saída ${code}.`}`))
    })
    // Se o agente sair antes de ler tudo, o motivo aparece no evento "close"
    child.stdin.on('error', () => {})
    child.stdin.end(prompt)
  })
}
