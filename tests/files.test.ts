import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { checkPath } from '../src/main/modules/files/domain/file-path'
import * as files from '../src/main/modules/files/infra/project-files'
import { readChanges } from '../src/main/modules/git/infra/git-repository'
import { rankFiles } from '../src/renderer/src/lib/file-search'

let root = ''
let work = ''
const signal = new AbortController().signal
const plain = { matchCase: false, wholeWord: false }

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'devforge-files-'))
  work = join(root, 'projeto')
  await mkdir(join(work, 'src'), { recursive: true })
  await writeFile(join(root, 'segredo.txt'), 'fora')
})
after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

test('Caminhos que saem do projeto ou entram no .git são recusados', () => {
  for (const path of [
    '',
    '/etc/passwd',
    '../x',
    'a/../../x',
    'a//b',
    './a',
    '.git/config',
    'a/.GIT'
  ])
    assert.throws(() => checkPath(path), path)
  for (const path of ['a\\..\\b', 'C:x', 'a:fluxo', 'nome.'])
    assert.throws(() => checkPath(path, 'win32'), path)
  assert.equal(checkPath('src/.gitignore'), 'src/.gitignore')
})

test('Um atalho não abre nem grava o que está fora do projeto', async (t) => {
  try {
    await symlink(join(root, 'segredo.txt'), join(work, 'atalho.txt'))
    await symlink(root, join(work, 'fora'), 'dir')
  } catch {
    return t.skip('O Windows só cria atalhos com permissão de administrador')
  }
  const draft = { content: 'x', encoding: 'utf8', version: null } as const
  await assert.rejects(files.readProjectFile(work, 'atalho.txt'), /fora da pasta/)
  await assert.rejects(files.saveProjectFile(work, 'atalho.txt', draft), /fora da pasta/)
  await assert.rejects(files.createItem(work, 'fora/novo.txt', false), /fora da pasta/)
  assert.deepEqual(Object.keys(await files.listFolders(work, ['fora'])), [])
  assert.equal(await readFile(join(root, 'segredo.txt'), 'utf8'), 'fora')
  await rm(join(work, 'atalho.txt'))
  await rm(join(work, 'fora'))
})

test('Salvar não passa por cima do que outro programa gravou', async () => {
  await files.createItem(work, 'src/a.ts', false)
  await assert.rejects(files.createItem(work, 'src/a.ts', false), /Já existe/)
  const opened = await files.readProjectFile(work, 'src/a.ts')
  assert.ok(opened.kind === 'text')
  const draft = { content: 'olá\r\n', encoding: opened.encoding, version: opened.version }
  const version = await files.saveProjectFile(work, 'src/a.ts', draft)
  assert.ok(version)
  assert.equal(await files.saveProjectFile(work, 'src/a.ts', draft), null)
  assert.equal(await readFile(join(work, 'src/a.ts'), 'utf8'), 'olá\r\n')
  assert.deepEqual(await files.readVersions(work, ['src/a.ts', 'sumiu']), {
    'src/a.ts': version,
    sumiu: null
  })
  assert.ok(await files.saveProjectFile(work, 'src/a.ts', { ...draft, version: null }))
})

test('Acentos antigos, marca de UTF-8 e arquivos que não são texto', async () => {
  const old = Buffer.from([0x61, 0xe7, 0xe3, 0x6f])
  await writeFile(join(work, 'velho.txt'), old)
  const opened = await files.readProjectFile(work, 'velho.txt')
  assert.ok(opened.kind === 'text')
  assert.equal(opened.content, 'ação')
  await files.saveProjectFile(work, 'velho.txt', { ...opened, content: 'ação!' })
  assert.deepEqual(await readFile(join(work, 'velho.txt')), Buffer.concat([old, Buffer.from('!')]))
  await assert.rejects(
    files.saveProjectFile(work, 'velho.txt', { ...opened, content: '🚀', version: null }),
    /Latin-1/
  )
  await writeFile(join(work, 'marca.txt'), '\uFEFFa')
  const marked = await files.readProjectFile(work, 'marca.txt')
  assert.ok(marked.kind === 'text' && marked.content === '\uFEFFa')
  await writeFile(join(work, 'dados.bin'), Buffer.from([1, 0, 2]))
  assert.equal((await files.readProjectFile(work, 'dados.bin')).kind, 'binary')
})

test('Renomear não apaga outro arquivo e aceita trocar só as maiúsculas', async () => {
  await assert.rejects(files.moveItem(work, 'velho.txt', 'marca.txt'), /Já existe/)
  await assert.rejects(files.moveItem(work, 'src', 'src/dentro'), /dela mesma/)
  await files.moveItem(work, 'velho.txt', 'Velho.txt')
  const { '': entries } = await files.listFolders(work, [''])
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ['src', 'dados.bin', 'marca.txt', 'Velho.txt']
  )
})

test('A busca respeita o .gitignore, e as mudanças partem da pasta do projeto', async () => {
  const run = (...args: string[]): Buffer => execFileSync('git', args, { cwd: root, stdio: 'pipe' })
  run('init')
  await writeFile(join(work, '.gitignore'), 'ignorado/\n')
  await mkdir(join(work, 'ignorado'))
  await writeFile(join(work, 'ignorado/x.ts'), 'total')
  await writeFile(join(work, 'src/b.ts'), 'const total = 1\n  soma(Total, subtotal) // $1.00\n')
  assert.ok((await files.listFiles(work)).includes('src/b.ts'))
  assert.ok(!(await files.listFiles(work)).includes('ignorado/x.ts'))

  const { files: found } = await files.searchFiles(work, { text: 'total', ...plain }, signal)
  assert.deepEqual(
    found.map((file) => [file.path, file.lines.map((item) => [item.line, item.column])]),
    [['src/b.ts', [[1, 7], [2, 8], [2, 18]]]] // prettier-ignore
  )
  const [, second] = found[0].lines
  assert.equal(second.excerpt.slice(second.start, second.start + second.length), 'Total')
  const count = async (text: string, options = plain): Promise<number> =>
    (await files.searchFiles(work, { text, ...options }, signal)).files.flatMap((f) => f.lines)
      .length
  assert.equal(await count('total', { matchCase: true, wholeWord: true }), 1)
  assert.equal(await count('$1.00'), 1)
  assert.equal(await count('.*'), 0)
  assert.equal((await readChanges(work))['src/b.ts'], 'new')
})

test('Abrir pelo nome põe primeiro quem combina melhor', () => {
  const paths = [
    'docs/usuario-lista.md',
    'src/lista/usuario.ts',
    'src/usuario.ts',
    'x/unrelated.ts'
  ]
  assert.equal(rankFiles('usuario.ts', paths)[0], 'src/usuario.ts')
  assert.deepEqual(rankFiles('lista/usu', paths), ['src/lista/usuario.ts'])
  assert.ok(rankFiles('usts', paths).includes('src/usuario.ts'))
  assert.deepEqual(rankFiles('zzz', paths), [])
})
