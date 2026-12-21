import type { AgentId, TerminalKind } from '../../../../shared/types'

export interface ShellCommand {
  file: string
  args: string[] | string
}

// Textos fixos: nada digitado pela pessoa entra na linha de comando. A descrição do
// projeto chega ao agente pelo arquivo DEVFORGE.md. Só ASCII, por causa do cmd.exe.
const START_PROMPT = 'Leia o arquivo DEVFORGE.md e construa o projeto descrito nele.'

function commandLine(kind: TerminalKind, agent: AgentId): string | null {
  if (kind === 'shell') return null
  if (kind === 'compose') return 'docker compose up -d'
  return kind === 'build' ? `${agent} "${START_PROMPT}"` : agent
}

export function shellCommand(
  kind: TerminalKind,
  agent: AgentId,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv
): ShellCommand {
  const line = commandLine(kind, agent)
  if (platform === 'win32') {
    // cmd.exe para os comandos: o PowerShell costuma bloquear os scripts .ps1 do npm
    return line
      ? { file: 'cmd.exe', args: `/k ${line}` }
      : { file: 'powershell.exe', args: ['-NoLogo'] }
  }
  const shell = env.SHELL || '/bin/bash'
  // Depois do comando o terminal continua aberto
  return line
    ? { file: shell, args: ['-i', '-l', '-c', `${line}; exec "${shell}" -i`] }
    : { file: shell, args: ['-l'] }
}
