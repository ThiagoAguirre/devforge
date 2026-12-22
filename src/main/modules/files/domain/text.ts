import type { FileEncoding, FoundLine, TextSearch } from '../../../../shared/files'
import { UserError } from '../../../core/errors'

const SAMPLE_BYTES = 8000
/** Quanto da linha aparece antes e depois do que foi achado */
const BEFORE = 40
const AFTER = 160

/** Um byte zero no começo quase sempre indica que não é texto, o mesmo critério do Git. */
export const isBinary = (bytes: Buffer): boolean => bytes.subarray(0, SAMPLE_BYTES).includes(0)

/** Arquivos antigos podem não ser UTF-8; abrir como se fossem estragaria os acentos ao salvar. */
export function decode(bytes: Buffer): { content: string; encoding: FileEncoding } {
  try {
    const content = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    return { content, encoding: 'utf8' }
  } catch {
    return { content: bytes.toString('latin1'), encoding: 'latin1' }
  }
}

export function encode(content: string, encoding: FileEncoding): Buffer {
  const bytes = Buffer.from(content, encoding)
  if (encoding === 'latin1' && bytes.toString('latin1') !== content) {
    throw new UserError(
      'Este arquivo usa uma codificação antiga (Latin-1), que não tem um dos caracteres que você digitou, como um emoji. Tire esse caractere para salvar.'
    )
  }
  return bytes
}

/** O texto procurado vale ao pé da letra: nenhum símbolo dele tem significado especial. */
export function searchPattern({ text, matchCase, wholeWord }: TextSearch): RegExp {
  const escaped = text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
  const source = wholeWord ? `(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])` : escaped
  return new RegExp(source, matchCase ? 'gu' : 'giu')
}

export function findLines(content: string, pattern: RegExp, limit: number): FoundLine[] {
  const found: FoundLine[] = []
  const lines = content.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)
  for (let i = 0; i < lines.length && found.length < limit; i++) {
    for (const match of lines[i].matchAll(pattern)) {
      const from = Math.max(0, match.index - BEFORE)
      const excerpt = lines[i].slice(from, match.index + match[0].length + AFTER)
      const shown = excerpt.trimStart()
      found.push({
        line: i + 1,
        column: match.index + 1,
        length: match[0].length,
        excerpt: shown,
        start: Math.max(0, match.index - from - (excerpt.length - shown.length))
      })
      if (found.length === limit) break
    }
  }
  return found
}
