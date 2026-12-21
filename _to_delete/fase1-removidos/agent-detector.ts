import { execFile } from 'node:child_process'
import type { AgentId } from '../../../../shared/types'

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

export async function detectAgents(): Promise<Record<AgentId, boolean>> {
  const [claude, codex] = await Promise.all([isInstalled('claude'), isInstalled('codex')])
  return { claude, codex }
}
