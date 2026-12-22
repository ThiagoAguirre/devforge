import type { FileContent, FileEncoding, FileVersion } from '@shared/files'
import type { Result } from '@shared/types'
import { monaco } from './monaco'

export interface Tab {
  path: string
  name: string
  /** Aberto com um clique: dá lugar ao próximo arquivo até ser alterado ou fixado */
  preview: boolean
  dirty: boolean
  body: 'loading' | 'text' | 'image' | 'notice'
  /** Endereço da imagem, ou o motivo de não abrir */
  detail: string
  /** O arquivo mudou ou sumiu do disco enquanto estava aberto */
  problem: 'changed' | 'missing' | null
}

export interface Place {
  line: number
  column: number
  length: number
}

interface EditorState {
  tabs: Tab[]
  active: string | null
  error: string | null
  /** Aumenta a cada pedido para mostrar um ponto do arquivo aberto */
  jumps: number
}

interface Document {
  model: monaco.editor.ITextModel
  encoding: FileEncoding
  version: FileVersion | null
  /** Versão do texto igual à do disco */
  savedId: number
  saving: boolean
}

const NOTICES: Record<string, string> = {
  binary: 'Este arquivo não é de texto, então não dá para mostrar aqui.',
  large: 'Este arquivo é grande demais para abrir aqui.'
}

export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)
export const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')))
export const isInside = (path: string, folder: string): boolean =>
  path === folder || path.startsWith(`${folder}/`)

/**
 * Arquivos abertos de um projeto. Vive fora da tela, para nada se perder ao trocar de módulo ou
 * voltar ao início.
 */
export class EditorSession {
  private state: EditorState = { tabs: [], active: null, error: null, jumps: 0 }
  private readonly listeners = new Set<() => void>()
  private readonly documents = new Map<string, Document>()
  private readonly views = new Map<string, monaco.editor.ICodeEditorViewState | null>()
  private wantsFocus = false
  private place: { path: string; place: Place } | null = null

  constructor(private readonly projectId: string) {}

  readonly get = (): EditorState => this.state
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  model(path: string): monaco.editor.ITextModel | null {
    return this.documents.get(path)?.model ?? null
  }
  encoding(path: string): FileEncoding {
    return this.documents.get(path)?.encoding ?? 'utf8'
  }
  view(path: string): monaco.editor.ICodeEditorViewState | null {
    return this.views.get(path) ?? null
  }
  keepView(path: string, view: monaco.editor.ICodeEditorViewState | null): void {
    if (this.documents.has(path)) this.views.set(path, view)
  }
  /** Com um clique na árvore, o teclado continua na árvore, como no VS Code. */
  takeFocus(): boolean {
    const wanted = this.wantsFocus
    this.wantsFocus = false
    return wanted
  }
  /** O ponto pedido por quem abriu o arquivo; vale uma vez só. */
  takePlace(path: string): Place | null {
    if (this.place?.path !== path) return null
    const { place } = this.place
    this.place = null
    return place
  }
  dirtyIn(folder?: string): Tab[] {
    return this.state.tabs.filter(
      (tab) => tab.dirty && (folder === undefined || isInside(tab.path, folder))
    )
  }
  clearError(): void {
    this.set({ error: null })
  }

  async open(path: string, options: { preview?: boolean; place?: Place } = {}): Promise<void> {
    const { preview = false, place } = options
    if (place) this.place = { path, place }
    this.wantsFocus = !preview || place !== undefined
    const { tabs, jumps } = this.state
    if (tabs.some((tab) => tab.path === path)) {
      if (!preview) this.patch(path, { preview: false })
      this.set({ active: path, jumps: jumps + 1 })
      return
    }
    const tab: Tab = {
      path,
      name: nameOf(path),
      preview,
      dirty: false,
      body: 'loading',
      detail: '',
      problem: null
    }
    const replaced = preview ? tabs.findIndex((item) => item.preview) : -1
    if (replaced >= 0) {
      this.forget(tabs[replaced].path)
      this.set({ tabs: tabs.with(replaced, tab), active: path })
    } else {
      const at = tabs.findIndex((item) => item.path === this.state.active) + 1 || tabs.length
      this.set({ tabs: tabs.toSpliced(at, 0, tab), active: path })
    }
    const result = await window.devforge.files.read(this.projectId, path)
    // A aba pode ter sido fechada enquanto o arquivo era lido
    if (this.state.tabs.includes(tab)) this.fill(path, result)
    else if (this.tab(path)?.body === 'loading') this.fill(path, result)
  }

  activate(path: string): void {
    this.wantsFocus = true
    this.set({ active: path })
  }
  pin(path: string): void {
    this.patch(path, { preview: false })
  }

  close(path: string): void {
    const { tabs, active } = this.state
    const at = tabs.findIndex((tab) => tab.path === path)
    if (at < 0) return
    const rest = tabs.toSpliced(at, 1)
    this.set({
      tabs: rest,
      active: active === path ? (rest[Math.min(at, rest.length - 1)]?.path ?? null) : active
    })
    this.forget(path)
  }
  closeIn(folder: string): void {
    for (const tab of this.state.tabs) if (isInside(tab.path, folder)) this.close(tab.path)
  }

  /** `force` grava por cima do que outro programa tiver escrito. */
  async save(path: string, force = false): Promise<boolean> {
    const document = this.documents.get(path)
    if (!document || document.saving) return false
    const { model, encoding, version } = document
    const id = model.getAlternativeVersionId()
    document.saving = true
    const result = await window.devforge.files.save(this.projectId, path, {
      content: model.getValue(monaco.editor.EndOfLinePreference.TextDefined, true),
      encoding,
      version: force ? null : version
    })
    document.saving = false
    if (!result.ok) {
      this.set({ error: result.error })
      return false
    }
    if (result.value === null) {
      await this.check()
      return false
    }
    document.version = result.value
    document.savedId = id
    this.patch(path, { problem: null, preview: false })
    this.markDirty(path)
    this.set({ error: null })
    return true
  }

  async saveAll(): Promise<void> {
    for (const tab of this.dirtyIn()) await this.save(tab.path)
  }

  /** Troca o texto pelo que está no disco. Dá para desfazer com Ctrl+Z. */
  async reload(path: string): Promise<void> {
    const document = this.documents.get(path)
    const before = document?.model.getAlternativeVersionId()
    const result = await window.devforge.files.read(this.projectId, path)
    if (!document || this.documents.get(path) !== document) return
    if (!result.ok || result.value.kind !== 'text') {
      this.set({ error: result.ok ? NOTICES[result.value.kind] : result.error })
      return
    }
    // A pessoa digitou enquanto o arquivo era lido
    if (document.model.getAlternativeVersionId() !== before) return
    const { content, encoding, version } = result.value
    const { model } = document
    const text = content.replace(/^\uFEFF/, '')
    if (model.getValue() !== text) {
      model.pushStackElement()
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text }], () => null)
      model.pushStackElement()
    }
    Object.assign(document, { encoding, version, savedId: model.getAlternativeVersionId() })
    this.patch(path, { problem: null })
    this.markDirty(path)
  }

  /** Percebe o que outros programas, como o Git ou uma IA, mudaram nos arquivos abertos. */
  async check(): Promise<void> {
    const known = new Map([...this.documents].map(([path, item]) => [path, item.version]))
    if (known.size === 0) return
    const result = await window.devforge.files.versions(this.projectId, [...known.keys()])
    if (!result.ok) return
    for (const [path, version] of Object.entries(result.value)) {
      const document = this.documents.get(path)
      const tab = this.tab(path)
      if (!document || !tab || document.saving || document.version !== known.get(path)) continue
      if (version === null) this.patch(path, { problem: 'missing' })
      else if (version === document.version) this.patch(path, { problem: null })
      else if (tab.dirty) this.patch(path, { problem: 'changed' })
      else await this.reload(path)
    }
  }

  /** Acompanha um arquivo ou uma pasta que mudou de nome. */
  moved(from: string, to: string): void {
    const rename = (path: string): string =>
      isInside(path, from) ? to + path.slice(from.length) : path
    for (const [path, document] of [...this.documents]) {
      const next = rename(path)
      if (next === path) continue
      // O endereço decide a linguagem, então o texto passa para um modelo novo
      const dirty = document.model.getAlternativeVersionId() !== document.savedId
      const model = this.createModel(
        next,
        document.model.getValue(monaco.editor.EndOfLinePreference.TextDefined, true)
      )
      this.documents.set(next, {
        ...document,
        model,
        savedId: dirty ? -1 : model.getAlternativeVersionId()
      })
      this.views.set(next, this.views.get(path) ?? null)
      this.forget(path)
    }
    const { tabs, active } = this.state
    this.set({
      tabs: tabs.map((tab) => {
        const path = rename(tab.path)
        return path === tab.path ? tab : { ...tab, path, name: nameOf(path) }
      }),
      active: active && rename(active)
    })
  }

  private tab(path: string): Tab | undefined {
    return this.state.tabs.find((tab) => tab.path === path)
  }

  private set(change: Partial<EditorState>): void {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }

  private patch(path: string, change: Partial<Tab>): void {
    const tab = this.tab(path)
    if (!tab) return
    const same = (Object.keys(change) as (keyof Tab)[]).every((key) => tab[key] === change[key])
    if (same) return
    this.set({
      tabs: this.state.tabs.map((item) => (item === tab ? { ...tab, ...change } : item))
    })
  }

  private markDirty(path: string): void {
    const document = this.documents.get(path)
    if (!document) return
    const dirty = document.model.getAlternativeVersionId() !== document.savedId
    this.patch(path, dirty ? { dirty, preview: false } : { dirty })
  }

  private fill(path: string, result: Result<FileContent>): void {
    if (!result.ok) return this.patch(path, { body: 'notice', detail: result.error })
    const file = result.value
    if (file.kind === 'image') return this.patch(path, { body: 'image', detail: file.url })
    if (file.kind !== 'text')
      return this.patch(path, { body: 'notice', detail: NOTICES[file.kind] })
    const model = this.createModel(path, file.content)
    this.documents.set(path, {
      model,
      encoding: file.encoding,
      version: file.version,
      savedId: model.getAlternativeVersionId(),
      saving: false
    })
    this.patch(path, { body: 'text' })
  }

  private createModel(path: string, content: string): monaco.editor.ITextModel {
    const uri = monaco.Uri.from({ scheme: 'file', path: `/${this.projectId}/${path}` })
    monaco.editor.getModel(uri)?.dispose()
    const model = monaco.editor.createModel(content, undefined, uri)
    model.onDidChangeContent(() => {
      if (this.documents.get(path)?.model === model) this.markDirty(path)
    })
    return model
  }

  private forget(path: string): void {
    this.documents.get(path)?.model.dispose()
    this.documents.delete(path)
    this.views.delete(path)
  }
}

const sessions = new Map<string, EditorSession>()

/** Outra pasta no mesmo projeto começa com o editor vazio. */
export function sessionOf(projectId: string, folder: string): EditorSession {
  const key = `${projectId}:${folder}`
  const known = sessions.get(key)
  if (known) return known
  const session = new EditorSession(projectId)
  sessions.set(key, session)
  return session
}

// Quem pergunta se pode fechar é o processo principal
window.addEventListener('beforeunload', (event) => {
  if ([...sessions.values()].some((session) => session.dirtyIn().length > 0)) event.preventDefault()
})
