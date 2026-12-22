/** Um bloco do Terraform. Cada item do corpo é um valor, outro bloco ou uma linha em branco. */
export interface Block {
  head: string
  body: Item[]
}
export type Item = [name: string, value: string] | Block | null

export const block = (head: string, ...body: Item[]): Block => ({ head, body })

export const resource = (type: string, name: string, ...body: Item[]): Block =>
  block(`resource "${type}" "${name}"`, ...body)

/** Texto entre aspas. `${` e `%{` seriam lidos como código. */
export const text = (value: string): string =>
  JSON.stringify(value).replace(/([$%])\{/g, (mark, symbol: string) => symbol + mark)

export const list = (values: string[]): string => `[${values.join(', ')}]`

const isBlock = (item: Item): item is Block => item !== null && !Array.isArray(item)

/** Escreve como o `terraform fmt`, que alinha os sinais de igual de linhas vizinhas. */
export function render({ head, body }: Block, indent = ''): string {
  if (body.length === 0) return `${indent}${head} {}`
  const inner = `${indent}  `
  const lines: string[] = []
  let group: [string, string][] = []
  const flush = (): void => {
    const width = Math.max(...group.map(([name]) => name.length))
    lines.push(...group.map(([name, value]) => `${inner}${name.padEnd(width)} = ${value}`))
    group = []
  }
  const separate = (): void => {
    if (lines.length > 0 && lines.at(-1) !== '') lines.push('')
  }
  for (const item of body) {
    if (item === null) {
      flush()
      separate()
    } else if (isBlock(item)) {
      flush()
      separate()
      lines.push(render(item, inner))
      lines.push('')
    } else if (item[1].includes('\n')) {
      flush()
      separate()
      lines.push(`${inner}${item[0]} = ${item[1].replaceAll('\n', `\n${inner}`)}`)
      lines.push('')
    } else group.push(item)
  }
  flush()
  while (lines.at(-1) === '') lines.pop()
  return [`${indent}${head} {`, ...lines, `${indent}}`].join('\n')
}

/** Mapa ou objeto em várias linhas. Um valor de várias linhas interrompe o alinhamento. */
export function object(entries: [string, string][]): string {
  const lines: string[] = []
  let group: [string, string][] = []
  const flush = (): void => {
    const width = Math.max(...group.map(([name]) => name.length))
    lines.push(...group.map(([name, value]) => `  ${name.padEnd(width)} = ${value}`))
    group = []
  }
  for (const [name, value] of entries) {
    if (value.includes('\n')) {
      flush()
      lines.push(`  ${name} = ${value.replaceAll('\n', '\n  ')}`)
    } else group.push([name, value])
  }
  flush()
  return ['{', ...lines, '}'].join('\n')
}

/** Lista com um item por linha. */
export const rows = (items: string[]): string =>
  ['[', ...items.map((item) => `  ${item.replaceAll('\n', '\n  ')},`), ']'].join('\n')

/** Política de acesso, com cada permissão em um objeto. */
export const policy = (statements: [string, string][][]): string =>
  `jsonencode(${object([
    ['Version', '"2012-10-17"'],
    ['Statement', rows(statements.map(object))]
  ])})`
