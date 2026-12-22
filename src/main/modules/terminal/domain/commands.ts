export interface ShellCommand {
  file: string
  args: string[] | string
}

/** Usa o bash quando a imagem tem um. Ao sair do container, o terminal termina. */
export const containerCommand = (id: string, platform: NodeJS.Platform): ShellCommand => ({
  file: platform === 'win32' ? 'docker.exe' : 'docker',
  args: ['exec', '-it', id, 'sh', '-c', 'command -v bash >/dev/null && exec bash || exec sh']
})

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
