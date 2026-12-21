import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { ArchitectureGraph, GraphEdge, NodeKind } from '../../../../shared/architecture'
import { databaseName } from '../../docker/domain/compose'
import { readComposeFile } from '../../docker/infra/compose-reader'
import { findModules } from './project-scanner'

const SOURCE_FILE = /\.(ts|tsx|js|jsx|mjs|php|java|kt|py)$/
const IGNORED = new Set(['node_modules', 'vendor', 'target', 'dist', 'build', '__pycache__'])
const MAX_FILES = 3000
const MAX_FILE_BYTES = 300_000

function kindOf(image: string): NodeKind {
  if (databaseName(image)) return 'database'
  if (/kafka|redpanda|rabbitmq|nats|activemq|sqs/i.test(image)) return 'queue'
  if (/redis|valkey|memcached/i.test(image)) return 'cache'
  return 'service'
}

function composeGraph(source: string): ArchitectureGraph {
  const services =
    (parse(source) as { services?: Record<string, { image?: string; depends_on?: unknown }> })
      ?.services ?? {}
  const names = Object.keys(services)
  return {
    nodes: names.map((name) => ({
      id: `service:${name}`,
      label: name,
      kind: kindOf(String(services[name]?.image ?? ''))
    })),
    edges: names.flatMap((name) => {
      const needs = services[name]?.depends_on
      const targets = Array.isArray(needs) ? needs.map(String) : Object.keys(needs ?? {})
      return targets
        .filter((target) => target in services)
        .map((target) => ({ from: `service:${name}`, to: `service:${target}` }))
    })
  }
}

async function sourceFiles(root: string): Promise<string[]> {
  const files: string[] = []
  const pending = [root]
  while (pending.length > 0 && files.length < MAX_FILES) {
    const folder = pending.pop()!
    for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      if (entry.isDirectory()) {
        if (!IGNORED.has(entry.name)) pending.push(join(folder, entry.name))
      } else if (SOURCE_FILE.test(entry.name)) files.push(join(folder, entry.name))
    }
  }
  return files.slice(0, MAX_FILES)
}

/** Módulos citados nas linhas de import, por caminho relativo ou pela pasta "modules". */
export function importedModules(source: string, modules: string[]): Set<string> {
  const found = new Set<string>()
  for (const line of source.split('\n')) {
    if (!/^\s*(import|export|from|use|}\s*from)\b|require\(/.test(line)) continue
    if (!/\.\.|modules/i.test(line)) continue
    const parts = line.split(/[^\p{L}\p{N}_-]+/u)
    for (const name of modules) if (parts.includes(name)) found.add(name)
  }
  return found
}

async function moduleGraph(root: string): Promise<ArchitectureGraph> {
  const found = await findModules(root)
  if (!found) return { nodes: [], edges: [] }
  const edges = await Promise.all(
    found.names.map(async (name): Promise<GraphEdge[]> => {
      const targets = new Set<string>()
      for (const file of await sourceFiles(join(root, ...found.path, name))) {
        const info = await stat(file).catch(() => null)
        if (!info || info.size > MAX_FILE_BYTES) continue
        const source = await readFile(file, 'utf8').catch(() => '')
        for (const target of importedModules(source, found.names)) targets.add(target)
      }
      targets.delete(name)
      return [...targets].map((target) => ({ from: `module:${name}`, to: `module:${target}` }))
    })
  )
  return {
    nodes: found.names.map((name) => ({ id: `module:${name}`, label: name, kind: 'module' })),
    edges: edges.flat()
  }
}

/** Desenha o que existe de fato: serviços do Docker Compose e módulos do código. */
export async function detectGraph(root: string): Promise<ArchitectureGraph> {
  const [compose, modules] = await Promise.all([readComposeFile(root), moduleGraph(root)])
  let services: ArchitectureGraph = { nodes: [], edges: [] }
  try {
    if (compose) services = composeGraph(compose.source)
  } catch {
    // Compose com erro de sintaxe: a visão geral já avisa
  }
  return {
    nodes: [...services.nodes, ...modules.nodes],
    edges: [...services.edges, ...modules.edges]
  }
}
