import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { forgeConnect, forgePull } from '../src/main/ipc/schemas'
import { githubState, gitlabState, summarize } from '../src/main/modules/forge/domain/forge'
import { createGithub } from '../src/main/modules/forge/infra/github'
import { folderOf, isCloneUrl, parseRemote } from '../src/main/modules/git/domain/parse'
import { explainGit } from '../src/main/modules/git/infra/git-cli'
import * as git from '../src/main/modules/git/infra/git-repository'
import type { CheckState, ForgeCheck } from '../src/shared/forge'
import { relativeDate } from '../src/renderer/src/lib/dates'

let root = ''
let work = ''
const signal = new AbortController().signal
const run = (cwd: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd, stdio: 'pipe' }).toString()
const identify = (cwd: string): void => {
  run(cwd, 'config', 'user.name', 'Teste')
  run(cwd, 'config', 'user.email', 'teste@exemplo.com')
  run(cwd, 'config', 'core.autocrlf', 'false')
}
const states = async (): Promise<string[]> =>
  (await git.readStatus(work))!.files.map(
    (file) => `${file.staged ?? '.'}${file.unstaged ?? '.'} ${file.path}`
  )

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'devforge-git-'))
  work = join(root, 'projeto')
  await mkdir(join(work, 'sub'), { recursive: true })
})
after(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

test('Do primeiro commit ao descarte, com nomes de arquivo estranhos', async () => {
  assert.equal(await git.readStatus(work), null)
  await git.createRepository(work)
  identify(work)
  run(work, 'symbolic-ref', 'HEAD', 'refs/heads/main')
  await writeFile(join(work, '-a ção.txt'), 'um\n')
  await writeFile(join(work, 'sub', '[x].txt'), 'x\n')
  const all = ['-a ção.txt', 'sub/[x].txt']
  // Também vale quando o projeto é uma pasta dentro do repositório
  await git.changeFiles(join(work, 'sub'), 'stage', all)
  assert.deepEqual(await states(), ['A. -a ção.txt', 'A. sub/[x].txt'])
  await git.changeFiles(work, 'unstage', ['sub/[x].txt'])
  assert.deepEqual(await states(), ['A. -a ção.txt', '.A sub/[x].txt'])
  await git.changeFiles(work, 'stage', ['sub/[x].txt'])
  await git.commit(work, 'Primeiro\n\n#1 fica na mensagem')
  const [commit] = await git.readLog(work)
  assert.equal(commit.subject, 'Primeiro')
  assert.match((await git.readCommit(work, commit.hash)).message, /#1 fica/)

  await writeFile(join(work, '-a ção.txt'), 'dois\n')
  await writeFile(join(work, 'novo.txt'), 'novo\n')
  assert.match(await git.readDiff(work, '-a ção.txt', false), /-um\n\+dois/)
  assert.match(await git.readDiff(work, 'novo.txt', false), /\+novo/)
  await assert.rejects(git.readDiff(work, '../fora.txt', false), /mudaram/)
  await git.changeFiles(work, 'discard', ['-a ção.txt', 'novo.txt'])
  assert.deepEqual(await states(), [])
  assert.equal(await readFile(join(work, '-a ção.txt'), 'utf8'), 'um\n')
  await assert.rejects(access(join(work, 'novo.txt')))
})

test('Envia, percebe o que há de novo e não junta histórias diferentes', async () => {
  run(root, 'init', '--quiet', '--bare', '--initial-branch=main', 'servidor.git')
  await assert.rejects(git.sync(work, 'push', signal), /não tem um servidor/)
  await git.addRemote(work, join(root, 'servidor.git'))
  await git.sync(work, 'push', signal)
  assert.equal((await git.readStatus(work))?.upstream, 'origin/main')

  const other = await git.clone(root, 'outro', join(root, 'servidor.git'), signal)
  await assert.rejects(git.clone(root, 'outro', 'x', signal), /Já existe/)
  identify(other)
  await writeFile(join(other, 'z.txt'), 'z')
  run(other, 'add', '.')
  run(other, 'commit', '--quiet', '-m', 'z')
  run(other, 'push', '--quiet')
  await git.sync(work, 'fetch', signal)
  assert.equal((await git.readStatus(work))?.behind, 1)
  await git.createBranch(work, 'ajuste/pix')
  await assert.rejects(git.createBranch(work, '--force'), /Nome inválido/)
  await writeFile(join(work, 'k.txt'), 'k')
  await git.changeFiles(work, 'stage', ['k.txt'])
  await git.commit(work, 'k')
  await git.switchBranch(work, 'main')
  await assert.rejects(git.removeBranch(work, 'ajuste/pix'), /não estão em outra/)
  await git.sync(work, 'pull', signal)
  assert.equal((await git.readLog(work))[0].subject, 'z')
})

test('Entende o endereço do servidor e recusa os que rodariam comandos', () => {
  assert.deepEqual(parseRemote('git@gitlab.com:grupo/sub/app.git\n'), {
    host: 'gitlab.com',
    path: 'grupo/sub/app'
  })
  assert.deepEqual(parseRemote('https://ana:senha@GitHub.com/a/b.git'), {
    host: 'github.com',
    path: 'a/b'
  })
  assert.equal(parseRemote('C:\\repos\\app'), null)
  assert.ok(isCloneUrl('https://github.com/a/b.git'))
  for (const url of ['ext::sh -c x', '--upload-pack=x', 'file:///x', 'git@h:-x', 'https://-x/a']) {
    assert.equal(isCloneUrl(url), false, url)
  }
  assert.equal(folderOf('git@github.com:a/meu.app.git'), 'meu.app')
  assert.equal(explainGit('fatal: bad https://ana:senha@h/x'), 'bad https://h/x')
})

test('O token vai só para a API do servidor, e um redirecionamento é recusado', async () => {
  const original = globalThis.fetch
  const calls: { url: string; options: RequestInit }[] = []
  let answer = new Response('{"login":"ana"}')
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options: options! })
    return answer
  }
  try {
    const github = createGithub('github.com', 'tok')
    assert.equal(await github.user(), 'ana')
    assert.equal(calls[0].url, 'https://api.github.com/user')
    assert.equal(calls[0].options.redirect, 'manual')
    answer = new Response(null, { status: 302, headers: { location: 'https://outro.exemplo' } })
    await assert.rejects(github.user(), /mudou de endereço/)
    assert.equal(calls.length, 2)
    answer = new Response('{"message":"x","errors":[{"message":"Já existe um"}]}', { status: 422 })
    await assert.rejects(github.user(), /Já existe um/)
  } finally {
    globalThis.fetch = original
  }
  assert.equal(forgeConnect.safeParse(['h.com', 'github', 'abc\ndefghijk']).success, false)
  assert.equal(forgeConnect.safeParse(['h.com/x@y', 'github', 'abcdefghijk']).success, false)
  const pull = { title: ' ', body: '', branch: 'a', base: 'b', draft: false }
  assert.equal(forgePull.safeParse(pull).success, false)
})

test('Uma falha reprova as verificações, e uma pendência espera', () => {
  const check = (state: CheckState): ForgeCheck => ({ name: '', state, url: null })
  assert.equal(summarize([]), 'none')
  assert.equal(summarize([check('success'), check('pending')]), 'pending')
  assert.equal(summarize([check('pending'), check('failure')]), 'failure')
  assert.equal(githubState('completed', 'skipped'), 'success')
  assert.equal(githubState('completed', 'timed_out'), 'failure')
  assert.equal(githubState('in_progress', null), 'pending')
  assert.equal(gitlabState('created'), 'pending')
})

test('Datas recentes em palavras', () => {
  const now = Date.parse('2026-01-10T12:00:00Z')
  assert.equal(relativeDate('2026-01-10T12:05:00Z', now), 'agora')
  assert.equal(relativeDate('2026-01-10T09:30:00Z', now), 'há 2 horas')
  assert.equal(relativeDate('2026-01-07T12:00:00Z', now), 'há 3 dias')
})
