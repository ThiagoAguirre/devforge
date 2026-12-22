import {
  lstat,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  stat,
  writeFile
} from 'node:fs/promises'
import { dirname, extname, isAbsolute, join, relative } from 'node:path'
import type {
  FileContent,
  FileDraft,
  FileEntry,
  FileVersion,
  SearchResult,
  TextSearch
} from '../../../../shared/files'
import { UserError } from '../../../core/errors'
import { listTracked } from '../../git/infra/git-repository'
import { checkPath } from '../domain/file-path'
import { decode, encode, findLines, isBinary, searchPattern } from '../domain/text'

const MAX_TEXT_BYTES = 5 * 1024 * 1024
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_SEARCHED_BYTES = 1024 * 1024
const MAX_FILES = 50_000
const MAX_FOUND = 2000
const MAX_FOUND_IN_FILE = 200
const READS_AT_ONCE = 16
/** Pastas de dependências e de resultados, que só atrapalham a busca fora do Git */
const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'out', 'target', 'venv'])
const IMAGES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon'
}

const MESSAGES: Record<string, string> = {
  ENOENT: 'Esse arquivo ou essa pasta não existe mais.',
  EEXIST: 'Já existe um arquivo ou uma pasta com esse nome.',
  ENOTEMPTY: 'Já existe um arquivo ou uma pasta com esse nome.',
  EACCES: 'O sistema não deu permissão para mexer nesse arquivo.',
  EPERM: 'O sistema não deu permissão para mexer nesse arquivo. Ele pode estar em uso.',
  EBUSY: 'Outro programa está usando esse arquivo.',
  EROFS: 'Essa pasta só permite leitura.',
  ENOSPC: 'O disco está cheio.',
  ENAMETOOLONG: 'Esse nome é grande demais.',
  ENOTDIR: 'Uma parte desse caminho é um arquivo, não uma pasta.'
}

async function explained<T>(action: Promise<T>): Promise<T> {
  try {
    return await action
  } catch (error) {
    const message = MESSAGES[(error as NodeJS.ErrnoException).code ?? '']
    throw message ? new UserError(message) : error
  }
}

const versionOf = (info: { mtimeMs: number; size: number }): FileVersion =>
  `${info.mtimeMs}-${info.size}`

const childOf = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name)

/** Um atalho dentro do projeto não pode levar para fora dele. */
async function checkInside(root: string, target: string): Promise<void> {
  const [base, real] = await explained(Promise.all([realpath(root), realpath(target)]))
  const way = relative(base, real)
  if (way.split(/[\\/]/)[0] === '..' || isAbsolute(way)) {
    throw new UserError('Esse atalho leva para fora da pasta do projeto.')
  }
}

/** Endereço real de algo que já existe. */
async function locate(root: string, path: string): Promise<string> {
  const target = join(root, checkPath(path))
  await checkInside(root, target)
  return target
}

/** Endereço do próprio item, sem seguir atalhos: serve para criar, mover e apagar. */
export async function locateItem(root: string, path: string): Promise<string> {
  const target = join(root, checkPath(path))
  await checkInside(root, dirname(target))
  return target
}

async function readFolder(root: string, folder: string): Promise<FileEntry[]> {
  const target = folder ? await locate(root, folder) : root
  const entries = await readdir(target, { withFileTypes: true })
  const items = await Promise.all(
    entries
      .filter((entry) => entry.name.toLowerCase() !== '.git')
      .map(async (entry): Promise<FileEntry> => {
        const isFolder = entry.isSymbolicLink()
          ? await stat(join(target, entry.name)).then(
              (info) => info.isDirectory(),
              () => false
            )
          : entry.isDirectory()
        return { name: entry.name, path: childOf(folder, entry.name), folder: isFolder }
      })
  )
  return items.sort(
    (a, b) =>
      Number(b.folder) - Number(a.folder) ||
      a.name.localeCompare(b.name, 'pt-BR', { numeric: true })
  )
}

/** Conteúdo de cada pasta pedida. Uma que não existe mais fica de fora; '' é a raiz. */
export async function listFolders(
  root: string,
  folders: string[]
): Promise<Record<string, FileEntry[]>> {
  if (!(await stat(root).catch(() => null))) {
    throw new UserError('A pasta do projeto não existe mais.')
  }
  const found: Record<string, FileEntry[]> = {}
  await Promise.all(
    folders.map(async (folder) => {
      const entries = await readFolder(root, folder).catch(() => null)
      if (entries) found[folder] = entries
    })
  )
  return found
}

export async function readProjectFile(root: string, path: string): Promise<FileContent> {
  const target = await locate(root, path)
  const info = await explained(stat(target))
  // Um dispositivo ou um cano de comunicação nunca termina de ser lido
  if (!info.isFile()) throw new UserError('Isso não é um arquivo comum.')
  const type = IMAGES[extname(path).toLowerCase()]
  if (info.size > (type ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES)) return { kind: 'large' }
  const bytes = await explained(readFile(target))
  if (type) return { kind: 'image', url: `data:${type};base64,${bytes.toString('base64')}` }
  if (isBinary(bytes)) return { kind: 'binary' }
  return { kind: 'text', ...decode(bytes), version: versionOf(info) }
}

/** Versão atual de cada arquivo; null quando ele não existe mais. */
export async function readVersions(
  root: string,
  paths: string[]
): Promise<Record<string, FileVersion | null>> {
  const versions = await Promise.all(
    paths.map(async (path) => {
      const info = await stat(join(root, checkPath(path))).catch(() => null)
      return [path, info?.isFile() ? versionOf(info) : null] as const
    })
  )
  return Object.fromEntries(versions)
}

/** Devolve a versão nova, ou null sem gravar nada se outro programa mudou o arquivo antes. */
export async function saveProjectFile(
  root: string,
  path: string,
  { content, encoding, version }: FileDraft
): Promise<FileVersion | null> {
  const bytes = encode(content, encoding)
  const item = await locateItem(root, path)
  const current = await stat(item).catch(() => null)
  // Um atalho quebrado também conta: gravar nele criaria um arquivo onde ele aponta
  if (current || (await lstat(item).catch(() => null))) await checkInside(root, item)
  if (current && !current.isFile()) throw new UserError('Isso não é um arquivo comum.')
  if (version !== null && (!current || versionOf(current) !== version)) return null
  await explained(writeFile(item, bytes))
  return versionOf(await explained(stat(item)))
}

export async function createItem(root: string, path: string, folder: boolean): Promise<void> {
  const target = await locateItem(root, path)
  await explained(folder ? mkdir(target) : writeFile(target, '', { flag: 'wx' }))
}

export async function moveItem(root: string, from: string, to: string): Promise<void> {
  const [source, target] = await Promise.all([locateItem(root, from), locateItem(root, to)])
  const [old, taken] = await Promise.all([
    explained(lstat(source)),
    lstat(target).catch(() => null)
  ])
  // Em discos que não separam maiúsculas, trocar só a caixa das letras encontra o próprio arquivo
  const same = taken && taken.ino === old.ino && from.toLowerCase() === to.toLowerCase()
  if (taken && !same) throw new UserError(MESSAGES.EEXIST)
  if (to.startsWith(`${from}/`)) {
    throw new UserError('Uma pasta não pode ir para dentro dela mesma.')
  }
  await explained(rename(source, target))
}

async function walk(root: string): Promise<string[]> {
  const found: string[] = []
  const visit = async (folder: string): Promise<void> => {
    const entries = await readdir(join(root, folder), { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (found.length >= MAX_FILES) return
      const path = childOf(folder, entry.name)
      if (entry.isFile()) found.push(path)
      else if (entry.isDirectory() && entry.name !== '.git' && !SKIP.has(entry.name)) {
        await visit(path)
      }
    }
  }
  await visit('')
  return found
}

/** Todos os arquivos do projeto, sem os que o .gitignore esconde. */
export async function listFiles(root: string): Promise<string[]> {
  const tracked = await listTracked(root).catch(() => null)
  const files = tracked?.length ? tracked : await walk(root)
  return files.slice(0, MAX_FILES).sort((a, b) => a.localeCompare(b))
}

async function readSearchable(target: string): Promise<string | null> {
  // lstat: um atalho poderia levar para fora do projeto
  const info = await lstat(target).catch(() => null)
  if (!info?.isFile() || info.size > MAX_SEARCHED_BYTES) return null
  const bytes = await readFile(target).catch(() => null)
  return bytes && !isBinary(bytes) ? decode(bytes).content : null
}

export async function searchFiles(
  root: string,
  search: TextSearch,
  signal: AbortSignal
): Promise<SearchResult> {
  const pattern = searchPattern(search)
  const paths = await listFiles(root)
  const files: SearchResult['files'] = []
  let total = 0
  let truncated = false
  for (let i = 0; i < paths.length && !truncated; i += READS_AT_ONCE) {
    signal.throwIfAborted()
    const group = paths.slice(i, i + READS_AT_ONCE)
    const contents = await Promise.all(group.map((path) => readSearchable(join(root, path))))
    for (const [n, content] of contents.entries()) {
      if (content === null || truncated) continue
      const lines = findLines(content, pattern, MAX_FOUND_IN_FILE)
      if (lines.length === 0) continue
      files.push({ path: group[n], lines })
      total += lines.length
      truncated = total >= MAX_FOUND
    }
  }
  return { files, truncated }
}
