import { spawn } from 'node:child_process'
import { UserError } from '../../../core/errors'

const MAX_OUTPUT = 20 * 1024 * 1024
const LOCAL_TIMEOUT_MS = 30_000

interface Options {
  input?: string
  timeout?: number
  signal?: AbortSignal
  /** Códigos de saída que não são erro, além do zero */
  accept?: number[]
}

export interface GitOutput {
  code: number
  stdout: string
  stderr: string
}

const MESSAGES: [RegExp, string][] = [
  [
    /Please tell me who you are|unable to auto-detect email|empty ident name/i,
    'O Git ainda não sabe quem você é. No terminal, rode: git config --global user.name "Seu nome" e git config --global user.email "seu@email".'
  ],
  [
    /dubious ownership/i,
    'O Git recusou esta pasta porque ela é de outro usuário do computador. Se você confia nela, adicione a pasta em safe.directory pelo terminal.'
  ],
  [
    /could not read (Username|Password)|terminal prompts disabled|Authentication failed|Invalid username or (password|token)|HTTP Basic: Access denied/i,
    'O servidor pediu login. Entre uma vez pelo terminal com git pull, ou configure o Git Credential Manager ou uma chave SSH.'
  ],
  [
    /Permission denied \(|Host key verification failed|Load key/i,
    'O servidor não aceitou a chave SSH deste computador. Teste a conexão pelo terminal.'
  ],
  [
    /Could not resolve host|unable to access|Connection (refused|timed out)|Could not read from remote/i,
    'Não consegui falar com o servidor do repositório. Confira a internet e o endereço.'
  ],
  [
    /\(fetch first\)|\(non-fast-forward\)|tip of your current branch is behind/i,
    'O servidor tem commits que você ainda não baixou. Clique em Baixar antes de enviar.'
  ],
  [
    /Not possible to fast-forward|divergent branches/i,
    'Você e o servidor têm commits diferentes. Junte os dois pelo terminal, com git pull --rebase ou git merge.'
  ],
  [
    /would be overwritten by (checkout|merge)|commit your changes or stash/i,
    'Há alterações que seriam perdidas. Faça um commit delas ou descarte antes de continuar.'
  ],
  [
    /not fully merged/i,
    'Esta branch tem commits que não estão em outra. Apague pelo terminal se tiver certeza.'
  ],
  [/already exists/i, 'Já existe algo com esse nome.'],
  [
    /protected branch|\(pre-receive hook declined\)/i,
    'O servidor não aceita envio direto nesta branch.'
  ],
  [/nothing to commit|no changes added to commit/i, 'Não há nada preparado para o commit.'],
  [/index\.lock/i, 'Outro programa está usando o Git nesta pasta. Tente de novo em instantes.'],
  [/not a git repository/i, 'Esta pasta não é um repositório do Git.']
]

export function explainGit(stderr: string): string {
  const known = MESSAGES.find(([pattern]) => pattern.test(stderr))
  if (known) return known[1]
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('hint:'))
  const main = lines.find((line) => /^(fatal|error):/.test(line)) ?? lines.at(-1)
  // Uma senha no endereço do repositório não pode aparecer na tela
  return (
    main?.replace(/^(fatal|error): /, '').replace(/\/\/[^/@\s]+@/g, '//') ||
    'O Git não conseguiu terminar.'
  )
}

/** Roda o Git sem shell: cada argumento chega inteiro, mesmo com espaços ou símbolos. */
export function git(cwd: string, args: string[], options: Options = {}): Promise<GitOutput> {
  const child = spawn(
    'git',
    // O repositório pode vir de outra pessoa; este é um programa que ele poderia mandar rodar
    ['-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', ...args],
    {
      cwd,
      windowsHide: true,
      env: {
        ...process.env,
        LC_ALL: 'C',
        // Sem terminal, uma pergunta de senha deixaria o app esperando para sempre
        GIT_TERMINAL_PROMPT: '0',
        GIT_ALLOW_PROTOCOL: 'https:http:ssh:git:file',
        GIT_PAGER: 'cat',
        GIT_EDITOR: 'true'
      }
    }
  )
  return new Promise((resolve, reject) => {
    const [out, errors]: [Buffer[], Buffer[]] = [[], []]
    let size = 0
    let problem: string | null = null
    const stop = (reason: string): void => {
      problem ??= reason
      child.kill()
    }
    const timer = setTimeout(
      () => stop('O Git demorou demais para responder.'),
      options.timeout ?? LOCAL_TIMEOUT_MS
    )
    const cancel = (): void => stop('Cancelado.')
    options.signal?.addEventListener('abort', cancel, { once: true })
    if (options.signal?.aborted) cancel()
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_OUTPUT) stop('A resposta do Git ficou grande demais para mostrar.')
      else out.push(chunk)
    })
    child.stderr.on('data', (chunk: Buffer) => errors.push(chunk))
    const finish = (): void => {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', cancel)
    }
    child.on('error', (error: NodeJS.ErrnoException) => {
      finish()
      reject(
        error.code === 'ENOENT'
          ? new UserError('Não encontrei o Git. Instale em git-scm.com e abra o app de novo.')
          : error
      )
    })
    child.on('close', (code) => {
      finish()
      const result = {
        code: code ?? 1,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(errors).toString('utf8')
      }
      if (problem) reject(new UserError(problem))
      else if (code === 0 || options.accept?.includes(result.code)) resolve(result)
      else reject(new UserError(explainGit(result.stderr || result.stdout)))
    })
    // O Git pode terminar antes de ler tudo
    child.stdin.on('error', () => {})
    child.stdin.end(options.input ?? '')
  })
}
