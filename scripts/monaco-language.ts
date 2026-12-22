import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Plugin } from 'vite'

const NAME = 'virtual:monaco-pt-br'
const FOLDER = 'node_modules/monaco-editor/esm/vs'
const DICTIONARY = 'src/renderer/src/modules/editor/monaco-pt-br.json'
const TEXT = /\blocalize2?\((\d+), ("(?:[^"\\]|\\.)*")/g

/** O número de cada texto muda entre versões do Monaco, então é lido do próprio pacote. */
function readTable(root: string): Record<number, string> {
  const dictionary: Record<string, string> = JSON.parse(
    readFileSync(join(root, DICTIONARY), 'utf8')
  )
  const table: Record<number, string> = {}
  for (const file of readdirSync(join(root, FOLDER), { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.js') || file.startsWith('nls')) continue
    for (const [, id, text] of readFileSync(join(root, FOLDER, file), 'utf8').matchAll(TEXT)) {
      // "&&" marca a letra de atalho nos menus
      const translated = dictionary[text.slice(1, -1).replace('&&', '').replaceAll("\\'", "'")]
      if (translated) table[Number(id)] = translated
    }
  }
  return table
}

/**
 * O Monaco publica o arquivo em português vazio. Este plugin monta a tabela que ele espera a
 * partir do nosso dicionário; o que não está lá continua em inglês.
 */
export function monacoLanguage(): Plugin {
  let root = process.cwd()
  return {
    name: 'monaco-pt-br',
    configResolved: (config) => {
      // A raiz do renderer é src/renderer
      root = join(config.root, '../..')
    },
    resolveId: (id) => (id === NAME ? `\0${NAME}` : null),
    load: (id) =>
      id === `\0${NAME}`
        ? `globalThis._VSCODE_NLS_MESSAGES = ${JSON.stringify(readTable(root))}
globalThis._VSCODE_NLS_LANGUAGE = 'pt-br'`
        : null
  }
}
