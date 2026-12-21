import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { spawn, type IPty } from 'node-pty'
import type {
  AgentId,
  Project,
  TerminalDataEvent,
  TerminalKind,
  TerminalSnapshot
} from '../../../../shared/types'
import { UserError } from '../../../core/errors'
import { shellCommand } from '../domain/commands'

const MAX_BUFFER = 200_000

interface Session {
  pty: IPty
  buffer: string
  offset: number
}

/** Mantém os terminais vivos enquanto a pessoa troca de tela. */
export class TerminalManager {
  private readonly sessions = new Map<string, Session>()

  constructor(private readonly emit: (event: TerminalDataEvent) => void) {}

  open(project: Project, kind: TerminalKind, agent: AgentId, restart: boolean): TerminalSnapshot {
    // 'build' e 'agent' são o mesmo terminal, começado de jeitos diferentes
    const slot = kind === 'build' || kind === 'agent' ? agent : kind
    const id = `${project.id}:${slot}`
    const running = this.sessions.get(id)
    if (running && !restart) return { id, buffer: running.buffer, offset: running.offset }
    if (running) this.close(id)
    if (!existsSync(project.path)) throw new UserError('A pasta do projeto não existe mais.')

    const command = shellCommand(kind, agent, process.platform, process.env)
    let pty: IPty
    try {
      pty = spawn(command.file, command.args, {
        name: 'xterm-256color',
        cols: 100,
        rows: 30,
        cwd: project.path,
        env: { ...process.env, HOME: process.env.HOME ?? homedir() }
      })
    } catch (error) {
      throw new UserError(`Não consegui abrir o terminal: ${(error as Error).message}`)
    }

    const session: Session = { pty, buffer: '', offset: 0 }
    this.sessions.set(id, session)
    const push = (data: string): void => {
      // Ignora a saída atrasada de uma sessão que já foi reiniciada
      if (this.sessions.get(id) !== session) return
      session.buffer = (session.buffer + data).slice(-MAX_BUFFER)
      session.offset += data.length
      this.emit({ id, data, offset: session.offset })
    }
    pty.onData(push)
    pty.onExit(() => {
      push('\r\n[terminal encerrado]\r\n')
      if (this.sessions.get(id) === session) this.sessions.delete(id)
    })
    return { id, buffer: '', offset: 0 }
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.pty.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    this.sessions.get(id)?.pty.resize(cols, rows)
  }

  closeProject(projectId: string): void {
    for (const id of [...this.sessions.keys()]) {
      if (id.startsWith(`${projectId}:`)) this.close(id)
    }
  }

  closeAll(): void {
    for (const id of [...this.sessions.keys()]) this.close(id)
  }

  private close(id: string): void {
    const session = this.sessions.get(id)
    this.sessions.delete(id)
    try {
      session?.pty.kill()
    } catch {
      // o processo já tinha terminado
    }
  }
}
