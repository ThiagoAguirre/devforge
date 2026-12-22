import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import CssWorker from 'monaco-editor/language/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker?worker'
import type { Theme } from '../../lib/preferences'

const WORKERS: Record<string, new () => Worker> = {
  css: CssWorker,
  scss: CssWorker,
  less: CssWorker,
  html: HtmlWorker,
  handlebars: HtmlWorker,
  razor: HtmlWorker,
  json: JsonWorker,
  typescript: TypeScriptWorker,
  javascript: TypeScriptWorker
}

self.MonacoEnvironment = {
  getWorker: (_, label) => new (WORKERS[label] ?? EditorWorker)()
}

// O editor não lê node_modules, então acusaria erro em todo import. Só a sintaxe é conferida.
for (const defaults of [
  monaco.typescript.typescriptDefaults,
  monaco.typescript.javascriptDefaults
]) {
  defaults.setDiagnosticsOptions({ noSemanticValidation: true, noSuggestionDiagnostics: true })
  defaults.setCompilerOptions({
    target: monaco.typescript.ScriptTarget.ESNext,
    module: monaco.typescript.ModuleKind.ESNext,
    moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
    jsx: monaco.typescript.JsxEmit.Preserve,
    allowJs: true,
    allowNonTsExtensions: true
  })
}
monaco.json.jsonDefaults.setDiagnosticsOptions({
  validate: true,
  allowComments: true,
  trailingCommas: 'ignore',
  enableSchemaRequest: false
})

// Formatos sem suporte próprio que ficam bem com as cores de um parecido
monaco.languages.register({
  id: 'ini',
  extensions: ['.toml', '.env', '.editorconfig'],
  filenames: ['.npmrc', '.gitconfig', '.env'],
  filenamePatterns: ['.env.*']
})
monaco.languages.register({ id: 'html', extensions: ['.vue', '.svelte', '.astro'] })
monaco.languages.register({ id: 'shell', filenames: ['.bashrc', '.zshrc', '.profile'] })
monaco.languages.register({ id: 'dockerfile', filenamePatterns: ['Dockerfile.*'] })

const token = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim()

/** Usa as cores do app, lidas do tema que está valendo agora. */
export function applyEditorTheme(theme: Theme): void {
  const name = `devforge-${theme}`
  monaco.editor.defineTheme(name, {
    base: theme === 'dark' ? 'vs-dark' : 'vs',
    inherit: true,
    rules: [],
    colors: {
      'editor.background': token('--panel'),
      'editor.foreground': token('--text'),
      'editorLineNumber.foreground': token('--edge'),
      'editorLineNumber.activeForeground': token('--text'),
      'editorCursor.foreground': token('--red-text'),
      'editorGutter.background': token('--panel'),
      'editorWidget.background': token('--panel'),
      'editorWidget.border': token('--line-strong'),
      'editorStickyScroll.background': token('--panel'),
      'minimap.background': token('--panel'),
      focusBorder: token('--red-text')
    }
  })
  monaco.editor.setTheme(name)
}

export { monaco }
