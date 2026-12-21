import { ipcMain } from 'electron'
import { z } from 'zod'
import { channel, TERMINAL_CHANNELS } from '../../shared/api'
import type { Result } from '../../shared/types'
import { UserError } from '../core/errors'
import { createHandlers, type Services } from './handlers'
import * as schemas from './schemas'

function handle(name: string, action: (...args: unknown[]) => unknown): void {
  ipcMain.handle(name, async (_event, ...args): Promise<Result<unknown>> => {
    try {
      return { ok: true, value: await action(...args) }
    } catch (error) {
      if (error instanceof UserError) return { ok: false, error: error.message }
      if (error instanceof z.ZodError) return { ok: false, error: error.issues[0].message }
      console.error(`[${name}]`, error)
      return { ok: false, error: 'Algo deu errado. Veja os detalhes no terminal do app.' }
    }
  })
}

export function registerIpc(services: Services): void {
  for (const [group, methods] of Object.entries(createHandlers(services))) {
    for (const [method, action] of Object.entries(methods)) handle(channel(group, method), action)
  }
  ipcMain.on(TERMINAL_CHANNELS.write, (_event, ...args) => {
    const input = schemas.terminalWrite.safeParse(args)
    if (input.success) services.terminals.write(...input.data)
  })
  ipcMain.on(TERMINAL_CHANNELS.resize, (_event, ...args) => {
    const input = schemas.terminalResize.safeParse(args)
    if (input.success) services.terminals.resize(...input.data)
  })
}
