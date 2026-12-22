const HEADER =
  /^(diff --git|index |--- |\+\+\+ |new file mode|deleted file mode|old mode|new mode|similarity index)/

function kindOf(line: string): string {
  if (line.startsWith('@@')) return 'place'
  if (line.startsWith('diff --git')) return 'file'
  if (HEADER.test(line)) return 'meta'
  if (line.startsWith('+')) return 'added'
  if (line.startsWith('-')) return 'removed'
  return ''
}

/** Diferença entre duas versões, com o que entrou e o que saiu em cores. */
export function DiffView({ diff }: { diff: string }): React.JSX.Element {
  if (diff.trim() === '') {
    return <p className="hint pad">Sem diferença no conteúdo para mostrar.</p>
  }
  // Dentro de um trecho, uma linha apagada que começa com "-- " parece um cabeçalho
  const { rows } = diff
    .replace(/\n$/, '')
    .split('\n')
    .reduce<{ inside: boolean; rows: { text: string; kind: string }[] }>(
      (state, text) => {
        let kind = kindOf(text)
        if (kind === 'file') state.inside = false
        if (kind === 'place') state.inside = true
        if (kind === 'meta' && state.inside) kind = text.startsWith('+') ? 'added' : 'removed'
        state.rows.push({ text, kind })
        return state
      },
      { inside: false, rows: [] }
    )
  return (
    <pre className="diff" tabIndex={0}>
      {rows.map(({ text, kind }, i) => (
        <span key={i} className={kind}>
          {text || ' '}
        </span>
      ))}
    </pre>
  )
}
