/** Situação de uma variável em um arquivo. O valor nunca sai do processo principal. */
export type VariableState = 'filled' | 'empty'

export interface EnvironmentFile {
  name: string
  /** Modelo sem valores, como .env.example */
  template: boolean
  /** Arquivo que completa este: .env.local só traz o que muda em .env */
  base: string | null
  variables: Record<string, VariableState>
}

/** Os arquivos .env de uma pasta. Em um monorepo há várias. */
export interface EnvironmentFolder {
  /** Caminho a partir da raiz do projeto; vazio na própria raiz */
  path: string
  files: EnvironmentFile[]
}

export type Situation = VariableState | 'inherited' | 'missing'

export function situationOf(
  folder: EnvironmentFolder,
  file: EnvironmentFile,
  name: string
): Situation {
  if (Object.hasOwn(file.variables, name)) return file.variables[name]
  const base = folder.files.find((item) => item.name === file.base)
  return base && Object.hasOwn(base.variables, name) ? 'inherited' : 'missing'
}

/** Nomes que aparecem em algum arquivo da pasta, em ordem alfabética. */
export const variablesOf = (folder: EnvironmentFolder): string[] =>
  [...new Set(folder.files.flatMap((file) => Object.keys(file.variables)))].sort((a, b) =>
    a.localeCompare(b)
  )

export const missingIn = (folder: EnvironmentFolder, file: EnvironmentFile): string[] =>
  variablesOf(folder).filter((name) => situationOf(folder, file, name) === 'missing')
