export interface ShellCommand {
  file: string
  args: string[] | string
}

/**
 * Programa a abrir no terminal. `line` é um comando fixo do app, nunca texto digitado na
 * tela; sem ele, abre só o terminal comum.
 */
export function shellCommand(
  line: string | null,
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv
): ShellCommand {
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
