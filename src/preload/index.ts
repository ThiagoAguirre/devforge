import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { channel, METHODS, TERMINAL_CHANNELS, type DevForgeApi } from '../shared/api'
import type { TerminalDataEvent } from '../shared/types'

// Única ponte entre a tela e o computador: a tela só alcança os métodos listados em METHODS.
const remote = Object.fromEntries(
  Object.entries(METHODS).map(([group, methods]) => [
    group,
    Object.fromEntries(
      methods.map((method) => [
        method,
        (...args: unknown[]) => ipcRenderer.invoke(channel(group, method), ...args)
      ])
    )
  ])
) as unknown as DevForgeApi

const api: DevForgeApi = {
  ...remote,
  terminal: {
    ...remote.terminal,
    write: (id, data) => ipcRenderer.send(TERMINAL_CHANNELS.write, id, data),
    resize: (id, cols, rows) => ipcRenderer.send(TERMINAL_CHANNELS.resize, id, cols, rows),
    onData: (listener) => {
      const handler = (_: IpcRendererEvent, event: TerminalDataEvent): void => listener(event)
      ipcRenderer.on(TERMINAL_CHANNELS.data, handler)
      return () => ipcRenderer.off(TERMINAL_CHANNELS.data, handler)
    }
  }
}

contextBridge.exposeInMainWorld('devforge', api)
