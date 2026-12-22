import { execFile } from 'node:child_process'
import type { AgentId } from '../../../../shared/types'
import { UserError } from '../../../core/errors'

function isInstalled(command: AgentId): Promise<boolean> {
  // Fora do Windows usa o shell da pessoa, que carrega o PATH do nvm e similares
  const [file, args] =
    process.platform === 'win32'
      ? ['where.exe', [command]]
      : [process.env.SHELL || '/bin/bash', ['-i', '-l', '-c', `command -v ${command}`]]
  return new Promise((done) => {
    execFile(file as string, args as string[], { timeout: 5000, windowsHide: true }, (error) =>
      done(!error)
    )
  })
}

let known: AgentId | null = null

/** Agente que responde as perguntas: o primeiro instalado, com preferência pelo Claude Code. */
export async function findAgent(): Promise<AgentId> {
  if (known) return known

  const [claude, codex] = await Promise.all([isInstalled('claude'), isInstalled('codex')])
  if (!claude && !codex) {
    throw new UserError('Para usar a IA, instale o Claude Code ou o Codex neste computador.')
  }
  known = claude ? 'claude' : 'codex'
  return known
}
