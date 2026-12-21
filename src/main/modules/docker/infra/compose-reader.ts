import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ProjectOverview } from '../../../../shared/types'
import { COMPOSE_FILES, parseCompose, serviceStates } from '../domain/compose'
import { docker, explainDocker, parseJsonLines } from './docker-cli'

export async function readComposeFile(
  projectPath: string
): Promise<{ file: string; source: string } | null> {
  for (const file of COMPOSE_FILES) {
    const source = await readFile(join(projectPath, file), 'utf8').catch(() => null)
    if (source !== null) return { file, source }
  }
  return null
}

export async function readDocker(projectPath: string): Promise<ProjectOverview['docker']> {
  const compose = await readComposeFile(projectPath)
  if (!compose) return { composeFile: null, services: [], problem: null }
  const { file, source } = compose

  let services: ProjectOverview['docker']['services']
  try {
    services = parseCompose(source)
  } catch {
    return { composeFile: file, services: [], problem: `${file} tem um erro de sintaxe` }
  }

  try {
    const { stdout } = await docker(['compose', 'ps', '--all', '--format', 'json'], {
      cwd: projectPath
    })
    const states = serviceStates(parseJsonLines(stdout))
    return {
      composeFile: file,
      services: services.map((s) => ({ ...s, state: states.get(s.name) ?? 'stopped' })),
      problem: null
    }
  } catch (error) {
    return { composeFile: file, services, problem: explainDocker(error) }
  }
}
