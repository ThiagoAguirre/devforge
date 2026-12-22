import type { HttpPair } from '@shared/http'
import { Icon } from '../../components/Icon'

interface PairsProps {
  /** Como chamar uma linha: "Cabeçalho" ou "Variável" */
  label: string
  value: HttpPair[]
  onChange: (value: HttpPair[]) => void
}

/** Lista de nome e valor. A última linha, vazia, cria outra ao ser preenchida. */
export function Pairs({ label, value, onChange }: PairsProps): React.JSX.Element {
  const rows = [...value, { name: '', value: '' }]
  const change = (index: number, part: Partial<HttpPair>): void =>
    onChange(
      index === value.length
        ? [...value, { name: '', value: '', ...part }]
        : value.map((pair, i) => (i === index ? { ...pair, ...part } : pair))
    )
  return (
    <div className="pairs">
      {rows.map((pair, index) => (
        <div key={index} className="toolbar">
          <input
            aria-label={`${label} ${index + 1}: nome`}
            placeholder={index === value.length ? `Novo: nome` : 'Nome'}
            maxLength={200}
            spellCheck={false}
            value={pair.name}
            onChange={(event) => change(index, { name: event.target.value })}
          />
          <input
            className="grow"
            aria-label={`${label} ${index + 1}: valor`}
            placeholder="Valor"
            spellCheck={false}
            value={pair.value}
            onChange={(event) => change(index, { value: event.target.value })}
          />
          <button
            className="icon-button"
            aria-label={`Remover ${pair.name || 'linha'}`}
            disabled={index === value.length}
            onClick={() => onChange(value.filter((_, i) => i !== index))}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}
