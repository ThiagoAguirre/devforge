import { stat } from 'node:fs/promises'
import type { Project, ProjectOverview } from '../../../../shared/types'
import {
  detectArchitecture,
  detectEnvironments,
  detectStacks
} from '../../architecture/infra/project-scanner'
import { findDatabase } from '../../docker/domain/compose'
import { readDocker } from '../../docker/infra/compose-reader'
import { detectRunCommands } from '../infra/run-commands'

export async function buildOverview(project: Project): Promise<ProjectOverview> {
  const info = await stat(project.path).catch(() => null)
  const [stacks, docker, architecture, environments, runCommands] = await Promise.all([
    detectStacks(project.path),
    readDocker(project.path),
    detectArchitecture(project.path),
    detectEnvironments(project.path),
    detectRunCommands(project.path)
  ])
  return {
    project,
    folderExists: info?.isDirectory() ?? false,
    stacks,
    docker,
    database: findDatabase(docker.services),
    architecture,
    environments,
    runCommands
  }
}
