import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ProjectOverview } from '../../../../shared/types'

const read = (root: string, file: string): Promise<string> =>
  readFile(join(root, file), 'utf8').catch(() => '')

async function folders(root: string, ...path: string[]): Promise<string[]> {
  const entries = await readdir(join(root, ...path), { withFileTypes: true }).catch(() => [])
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name)
}

function dependencies(source: string, ...keys: string[]): Set<string> {
  try {
    const json = JSON.parse(source)
    return new Set(keys.flatMap((key) => Object.keys(json[key] ?? {})))
  } catch {
    return new Set()
  }
}

export async function detectStacks(root: string): Promise<string[]> {
  const [pkg, composer, pom, gradle, gradleKts, requirements, pyproject] = await Promise.all(
    [
      'package.json',
      'composer.json',
      'pom.xml',
      'build.gradle',
      'build.gradle.kts',
      'requirements.txt',
      'pyproject.toml'
    ].map((file) => read(root, file))
  )
  const stacks: string[] = []

  if (composer) {
    const deps = dependencies(composer, 'require')
    if (deps.has('laravel/framework')) stacks.push('Laravel')
    else if (deps.has('cakephp/cakephp')) stacks.push('CakePHP')
    else stacks.push('PHP')
  }

  const java = pom + gradle + gradleKts
  if (java) stacks.push(java.includes('org.springframework.boot') ? 'Spring Boot' : 'Java')

  const python = (requirements + pyproject).toLowerCase()
  if (python) {
    if (python.includes('fastapi')) stacks.push('FastAPI')
    else if (python.includes('django')) stacks.push('Django')
    else if (python.includes('flask')) stacks.push('Flask')
    else stacks.push('Python')
  }

  if (pkg) {
    const deps = dependencies(pkg, 'dependencies', 'devDependencies')
    const known: [string, string][] = [
      ['electron', 'Electron'],
      ['next', 'Next.js'],
      ['@nestjs/core', 'NestJS'],
      ['express', 'Express'],
      ['fastify', 'Fastify'],
      ['vue', 'Vue'],
      ['react', 'React']
    ]
    const found = known.filter(([name]) => deps.has(name)).map(([, label]) => label)
    // Next.js já implica React
    const labels = found.includes('Next.js') ? found.filter((l) => l !== 'React') : found
    if (labels.length > 0) stacks.push(...labels)
    else if (!composer) stacks.push('Node.js')
  }
  return stacks
}

const MODULE_ROOTS = [
  ['src', 'modules'],
  ['src', 'main', 'modules'],
  ['app', 'Modules'],
  ['app', 'modules'],
  ['modules'],
  ['Modules']
]

const hasCleanLayers = (names: string[]): boolean => {
  const lower = names.map((name) => name.toLowerCase())
  return lower.includes('domain') && lower.some((n) => n === 'application' || n.startsWith('infra'))
}

export async function findModules(
  root: string
): Promise<{ path: string[]; names: string[] } | null> {
  for (const path of MODULE_ROOTS) {
    const names = await folders(root, ...path)
    if (names.length > 0) return { path, names }
  }
  return null
}

/** Palpite pela estrutura de pastas; devolve null quando nada é reconhecido. */
export async function detectArchitecture(root: string): Promise<ProjectOverview['architecture']> {
  const found = await findModules(root)
  if (found) {
    const { path, names } = found
    const layers = await Promise.all(names.map((name) => folders(root, ...path, name)))
    const count = `${names.length} ${names.length === 1 ? 'módulo' : 'módulos'}`
    return {
      label: 'Monólito modular',
      detail: layers.some(hasCleanLayers) ? `${count} · Clean Architecture` : count
    }
  }

  const [top, src, app, http] = await Promise.all([
    folders(root),
    folders(root, 'src'),
    folders(root, 'app'),
    folders(root, 'app', 'Http')
  ])
  if (top.includes('apps') && top.includes('packages')) {
    const apps = await folders(root, 'apps')
    return { label: 'Monorepo', detail: `${apps.length} ${apps.length === 1 ? 'app' : 'apps'}` }
  }
  if (hasCleanLayers(src) || hasCleanLayers(app)) {
    return { label: 'Clean Architecture', detail: 'Camadas de domínio separadas' }
  }
  const names = new Set([...src, ...app, ...http].map((name) => name.toLowerCase()))
  if (names.has('controllers') || names.has('controller')) {
    const layered = names.has('services') || names.has('service')
    return layered
      ? { label: 'Em camadas', detail: 'Controllers e services' }
      : { label: 'MVC', detail: 'Models, views e controllers' }
  }
  return null
}

const ENVIRONMENT_NAMES: Record<string, string> = {
  '': 'local',
  local: 'local',
  dev: 'dev',
  development: 'dev',
  test: 'teste',
  testing: 'teste',
  staging: 'staging',
  prod: 'produção',
  production: 'produção'
}
const ORDER = ['local', 'dev', 'teste', 'staging', 'produção']

/** Lista os ambientes pelos nomes dos arquivos .env, sem ler o conteúdo deles. */
export async function detectEnvironments(root: string): Promise<ProjectOverview['environments']> {
  const files = await readdir(root).catch(() => [] as string[])
  const found = new Map<string, string>()
  for (const file of files.sort()) {
    const match = /^\.env(?:\.(.+))?$/.exec(file)
    if (!match || /example|sample|dist|template/.test(file)) continue
    const suffix = (match[1] ?? '').replace(/\.local$/, '')
    const name = ENVIRONMENT_NAMES[suffix] ?? suffix
    if (!found.has(name)) found.set(name, file)
  }
  const rank = (name: string): number => (ORDER.indexOf(name) + 1 || ORDER.length + 1) as number
  return [...found]
    .map(([name, file]) => ({ name, file }))
    .sort((a, b) => rank(a.name) - rank(b.name))
}
