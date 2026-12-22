import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { RunCommand } from '../../../../shared/types'
import { COMPOSE_FILES } from '../../docker/domain/compose'

const exists = (root: string, file: string): Promise<boolean> =>
  access(join(root, file)).then(
    () => true,
    () => false
  )

const PACKAGE_MANAGERS: [string, string][] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun']
]
const PACKAGE_SCRIPTS = ['dev', 'start', 'serve']

async function packageCommands(root: string): Promise<RunCommand[]> {
  let scripts: Record<string, unknown>
  try {
    scripts = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).scripts ?? {}
  } catch {
    return []
  }
  let manager = 'npm'
  for (const [lock, name] of PACKAGE_MANAGERS) if (await exists(root, lock)) manager = name
  return PACKAGE_SCRIPTS.filter((script) => typeof scripts[script] === 'string').map((script) => ({
    id: `script-${script}`,
    label: script === 'dev' ? 'Modo de desenvolvimento' : `Script ${script}`,
    command: `${manager} run ${script}`
  }))
}

/**
 * Descobre como o projeto roda pelos arquivos da pasta. Os comandos são montados só com
 * textos fixos daqui: nada escrito nos arquivos do projeto entra na linha de comando.
 */
export async function detectRunCommands(root: string): Promise<RunCommand[]> {
  const windows = process.platform === 'win32'
  const python = windows ? 'python' : 'python3'
  const [compose, artisan, cake, manage, maven, mavenWrapper, gradleWrapper, go] =
    await Promise.all([
      Promise.all(COMPOSE_FILES.map((file) => exists(root, file))).then((all) => all.some(Boolean)),
      exists(root, 'artisan'),
      exists(root, 'bin/cake.php'),
      exists(root, 'manage.py'),
      exists(root, 'pom.xml'),
      exists(root, 'mvnw'),
      exists(root, 'gradlew'),
      exists(root, 'go.mod')
    ])
  const boot =
    maven && (await readFile(join(root, 'pom.xml'), 'utf8').catch(() => '')).includes('spring-boot')
  const mvn = mavenWrapper ? (windows ? 'mvnw.cmd' : 'sh ./mvnw') : 'mvn'

  const found: (RunCommand | false)[] = [
    compose && { id: 'compose', label: 'Docker Compose', command: 'docker compose up -d' },
    artisan && { id: 'artisan', label: 'Servidor do Laravel', command: 'php artisan serve' },
    cake && { id: 'cake', label: 'Servidor do CakePHP', command: 'php bin/cake.php server' },
    manage && {
      id: 'django',
      label: 'Servidor do Django',
      command: `${python} manage.py runserver`
    },
    boot && { id: 'maven', label: 'Spring Boot', command: `${mvn} spring-boot:run` },
    gradleWrapper && {
      id: 'gradle',
      label: 'Spring Boot',
      command: `${windows ? 'gradlew.bat' : 'sh ./gradlew'} bootRun`
    },
    go && { id: 'go', label: 'Go', command: 'go run .' }
  ]
  return [...found.filter((item) => item !== false), ...(await packageCommands(root))]
}
