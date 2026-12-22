import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { electronApp, is, optimizer } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { TERMINAL_CHANNELS } from '../shared/api'
import { openAppDatabase } from './core/database'
import { seal } from './core/vault'
import { Requests } from './core/requests'
import { registerIpc } from './ipc/register'
import { AppBackup } from './modules/app-backup/application/app-backup'
import { ForgeAccounts } from './modules/forge/application/forge-accounts'
import { DiagramStore } from './modules/architecture/application/diagram-store'
import { HttpStore } from './modules/http/infra/http-store'
import { DatabaseService } from './modules/database/application/database-service'
import { ConnectionService } from './modules/connections/application/connection-service'
import { ConnectionStore } from './modules/connections/infra/connection-store'
import { ProjectService } from './modules/projects/application/project-service'
import { SqliteProjectRepository } from './modules/projects/infra/sqlite-project-repository'
import { SettingsStore } from './modules/settings/infra/settings-store'
import { TerminalManager } from './modules/terminal/infra/terminal-manager'

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0A0A0B',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true
    }
  })

  window.on('ready-to-show', () => window.show())

  // Links abrem no navegador; a janela do app nunca navega para outro endereço
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event) => {
    if (event.url !== window.webContents.getURL()) event.preventDefault()
  })

  // Fechar com arquivos sem salvar no editor: a tela avisa, e a pergunta é feita aqui
  window.webContents.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(window, {
      type: 'warning',
      message: 'Há arquivos sem salvar no editor.',
      detail: 'Se você fechar agora, essas alterações se perdem.',
      buttons: ['Fechar sem salvar', 'Voltar'],
      defaultId: 1,
      cancelId: 1
    })
    if (answer === 0) event.preventDefault()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    void window.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// Uma instância só: duas brigariam pelo mesmo banco local
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows()
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })

  void app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.devforge.app')
    app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

    const db = openAppDatabase(join(app.getPath('userData'), 'devforge.db'))
    const settings = new SettingsStore(db)
    const repository = new SqliteProjectRepository(db)
    const connectionStore = new ConnectionStore(db)
    const diagrams = new DiagramStore(settings)
    const httpStore = new HttpStore(settings)
    const projects = new ProjectService(repository)
    const terminals = new TerminalManager((event) => {
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.send(TERMINAL_CHANNELS.data, event)
      }
    })
    const requests = new Requests()
    const databases = new DatabaseService()
    registerIpc({
      projects,
      terminals,
      requests,
      settings,
      diagrams,
      forges: new ForgeAccounts(settings),
      httpStore,
      databases,
      connections: new ConnectionService(connectionStore, databases),
      backup: new AppBackup(db, repository, connectionStore, settings, diagrams, httpStore, seal)
    })
    app.on('will-quit', () => {
      requests.cancelAll()
      terminals.closeAll()
      db.close()
    })

    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
