import { appendFile, readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { missingIn, type EnvironmentFolder } from '../../../../shared/environments'
import { UserError } from '../../../core/errors'
import { describeFiles, isEnvironmentFile, readVariables, withVariables } from '../domain/env-file'

const MAX_BYTES = 1024 * 1024
/** Raiz, apps/ e apps/api/ */
const MAX_DEPTH = 2
const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'out', 'target', 'venv'])

async function readText(path: string): Promise<string | null> {
  const info = await stat(path).catch(() => null)
  // Um .env também pode ser a pasta de um ambiente Python
  if (!info?.isFile() || info.size > MAX_BYTES) return null
  return readFile(path, 'utf8').catch(() => null)
}

async function readFolder(root: string, path: string, names: string[]): Promise<EnvironmentFolder> {
  const files: EnvironmentFolder['files'] = []
  for (const file of describeFiles(names)) {
    const source = await readText(join(root, path, file.name))
    if (source !== null) files.push({ ...file, variables: readVariables(source) })
  }
  return { path, files }
}

/** Compara os arquivos .env do projeto. Devolve só nomes e se têm valor. */
export async function readEnvironments(root: string): Promise<EnvironmentFolder[]> {
  const found: EnvironmentFolder[] = []
  const visit = async (path: string, depth: number): Promise<void> => {
    const entries = await readdir(join(root, path), { withFileTypes: true }).catch(() => [])
    const names = entries.map((entry) => entry.name).filter(isEnvironmentFile)
    if (names.length > 0) {
      const folder = await readFolder(root, path, names)
      if (folder.files.length > 0) found.push(folder)
    }
    if (depth === MAX_DEPTH) return
    for (const entry of entries) {
      if (entry.isDirectory() && !entry.name.startsWith('.') && !SKIP.has(entry.name)) {
        await visit(path ? `${path}/${entry.name}` : entry.name, depth + 1)
      }
    }
  }
  await visit('', 0)
  return found
}

/** Põe no arquivo, sem valor, os nomes que os outros da mesma pasta têm. */
export async function addMissing(root: string, path: string, name: string): Promise<void> {
  // A pasta e o arquivo vêm da tela, então só valem os que a leitura encontra
  const folder = (await readEnvironments(root)).find((item) => item.path === path)
  const file = folder?.files.find((item) => item.name === name)
  if (!folder || !file) throw new UserError('Este arquivo não existe mais. Atualize a tela.')
  const names = missingIn(folder, file)
  if (names.length === 0) return
  const target = join(root, path, name)
  const source = await readFile(target, 'utf8')
  await appendFile(target, withVariables(source, names).slice(source.length))
}
