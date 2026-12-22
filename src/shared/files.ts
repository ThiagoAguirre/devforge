/** Arquivo de texto criado pelo app, ainda sem pasta. */
export interface TextFile {
  name: string
  content: string
}

/** Os caminhos partem da pasta do projeto e usam "/" em todos os sistemas. */
export interface FileEntry {
  name: string
  path: string
  folder: boolean
}

export type FileEncoding = 'utf8' | 'latin1'

/** Identifica o estado de um arquivo no disco, para perceber quando outro programa o muda. */
export type FileVersion = string

export type FileContent =
  | { kind: 'text'; content: string; encoding: FileEncoding; version: FileVersion }
  | { kind: 'image'; url: string }
  | { kind: 'binary' }
  | { kind: 'large' }

export interface FileDraft {
  content: string
  encoding: FileEncoding
  /** A versão que foi aberta; null grava por cima do que houver */
  version: FileVersion | null
}

export type FileChange = 'new' | 'changed' | 'conflict'

export interface TextSearch {
  text: string
  matchCase: boolean
  wholeWord: boolean
}

export interface FoundLine {
  /** A partir de 1, como nos editores */
  line: number
  column: number
  length: number
  /** O trecho da linha em volta do que foi achado, e onde ele começa no trecho */
  excerpt: string
  start: number
}

export interface SearchResult {
  files: { path: string; lines: FoundLine[] }[]
  /** Havia mais do que cabe mostrar */
  truncated: boolean
}
