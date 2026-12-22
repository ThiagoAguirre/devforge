import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { FileChange, FileEntry } from '@shared/files'
import { Icon } from '../../components/Icon'
import { isInside, nameOf, parentOf } from './session'

const CHANGES: Record<FileChange, { mark: string; label: string }> = {
  new: { mark: 'N', label: 'Arquivo novo' },
  changed: { mark: 'M', label: 'Alterado desde o último commit' },
  conflict: { mark: '!', label: 'Em conflito' }
}

/** Um nome sendo digitado na árvore: de um item novo ou de um que já existe. */
export type Naming =
  { action: 'create'; folder: string; kind: 'file' | 'folder' } | { action: 'rename'; path: string }

interface Row extends FileEntry {
  depth: number
}

interface FileTreeProps {
  folders: Record<string, FileEntry[]>
  changes: Record<string, FileChange>
  expanded: ReadonlySet<string>
  /** O item escolhido na árvore, que pode ser uma pasta */
  selected: string | null
  naming: Naming | null
  onSelect: (path: string) => void
  onToggle: (folder: string) => void
  onOpen: (path: string, preview: boolean) => void
  onNaming: (naming: Naming | null) => void
  onName: (name: string) => void
  onRemove: (entry: FileEntry) => void
  onCopy: (path: string) => void
}

function NameInput(props: {
  initial: string
  label: string
  onDone: (name: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const { initial, label, onDone, onCancel } = props
  const input = useRef<HTMLInputElement>(null)
  const finished = useRef(false)
  useEffect(() => {
    // A extensão quase nunca muda, então só o nome vem selecionado
    const dot = initial.lastIndexOf('.')
    input.current?.focus()
    input.current?.setSelectionRange(0, dot > 0 ? dot : initial.length)
  }, [initial])
  const finish = (value: string | null): void => {
    if (finished.current) return
    finished.current = true
    const name = value?.trim()
    if (name && name !== initial) onDone(name)
    else onCancel()
  }
  return (
    <input
      ref={input}
      aria-label={label}
      defaultValue={initial}
      spellCheck={false}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(event.currentTarget.value)
        }
        if (event.key === 'Escape') finish(null)
      }}
      onBlur={(event) => finish(event.currentTarget.value)}
    />
  )
}

export function FileTree(props: FileTreeProps): React.JSX.Element {
  const { folders, changes, expanded, selected, naming } = props
  const { onSelect, onToggle, onOpen, onNaming, onName, onRemove, onCopy } = props
  const tree = useRef<HTMLUListElement>(null)
  const [menu, setMenu] = useState<{ entry: FileEntry; x: number; y: number } | null>(null)

  const rows: Row[] = []
  const collect = (folder: string, depth: number): void => {
    for (const entry of folders[folder] ?? []) {
      rows.push({ ...entry, depth })
      if (entry.folder && expanded.has(entry.path)) collect(entry.path, depth + 1)
    }
  }
  collect('', 0)
  const changed = Object.entries(changes)
  const changeOf = (row: Row): FileChange | undefined =>
    row.folder
      ? !expanded.has(row.path) && changed.some(([path]) => isInside(path, row.path))
        ? 'changed'
        : undefined
      : changes[row.path]

  useEffect(() => {
    if (!menu) return
    const close = (): void => setMenu(null)
    window.addEventListener('pointerdown', close)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('blur', close)
    }
  }, [menu])

  useEffect(() => {
    tree.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  const press = (event: KeyboardEvent): void => {
    if (naming) return
    const at = rows.findIndex((row) => row.path === selected)
    const row = rows[at] as Row | undefined
    const go = (target: Row | undefined): void => {
      if (!target) return
      onSelect(target.path)
      const items = tree.current!.querySelectorAll<HTMLElement>('[role="treeitem"]')
      items[rows.indexOf(target)]?.focus()
    }
    const actions: Record<string, () => void> = {
      ArrowDown: () => go(rows[at + 1]),
      ArrowUp: () => go(rows[at - 1]),
      ArrowRight: () => {
        if (row?.folder && !expanded.has(row.path)) onToggle(row.path)
        else if (row?.folder) go(rows[at + 1])
      },
      ArrowLeft: () => {
        if (row?.folder && expanded.has(row.path)) onToggle(row.path)
        else if (row) go(rows.find((item) => item.path === parentOf(row.path)))
      },
      Enter: () => row && (row.folder ? onToggle(row.path) : onOpen(row.path, false)),
      F2: () => row && onNaming({ action: 'rename', path: row.path }),
      Delete: () => row && onRemove(row)
    }
    const action = actions[event.key]
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    action()
  }

  const newRow = (depth: number): React.JSX.Element | null =>
    naming?.action === 'create' ? (
      <li key="novo" className="file-row" style={{ '--depth': depth } as React.CSSProperties}>
        <span className="chevron" />
        <Icon name={naming.kind === 'folder' ? 'folder' : 'file'} size={15} />
        <NameInput
          initial=""
          label={naming.kind === 'folder' ? 'Nome da pasta nova' : 'Nome do arquivo novo'}
          onDone={onName}
          onCancel={() => onNaming(null)}
        />
      </li>
    ) : null

  const openMenu = (entry: FileEntry, x: number, y: number): void => {
    onSelect(entry.path)
    // Perto da borda, o menu abre para cima
    setMenu({ entry, x, y: Math.min(y, window.innerHeight - 200) })
  }
  const choose = (action: () => void) => () => {
    setMenu(null)
    action()
  }

  return (
    <>
      <ul className="file-tree" role="tree" aria-label="Arquivos" ref={tree} onKeyDown={press}>
        {naming?.action === 'create' && naming.folder === '' && newRow(0)}
        {rows.flatMap((row) => {
          const change = changeOf(row)
          const open = row.folder && expanded.has(row.path)
          const renaming = naming?.action === 'rename' && naming.path === row.path
          const item = (
            <li
              key={row.path}
              role="treeitem"
              aria-level={row.depth + 1}
              aria-selected={row.path === selected}
              aria-expanded={row.folder ? open : undefined}
              tabIndex={row.path === (selected ?? rows[0].path) ? 0 : -1}
              className={`file-row ${change ?? ''}`}
              style={{ '--depth': row.depth } as React.CSSProperties}
              onClick={() => {
                if (renaming) return
                onSelect(row.path)
                if (row.folder) onToggle(row.path)
                else onOpen(row.path, true)
              }}
              onDoubleClick={() => !row.folder && !renaming && onOpen(row.path, false)}
              onContextMenu={(event) => {
                event.preventDefault()
                openMenu(row, event.clientX, event.clientY)
              }}
            >
              <span className="chevron">{row.folder && (open ? '▾' : '▸')}</span>
              <Icon name={row.folder ? 'folder' : 'file'} size={15} />
              {renaming ? (
                <NameInput
                  initial={row.name}
                  label={`Nome novo de ${row.name}`}
                  onDone={onName}
                  onCancel={() => onNaming(null)}
                />
              ) : (
                <>
                  <span className="file-name" title={row.path}>
                    {row.name}
                  </span>
                  {change && (
                    <abbr title={row.folder ? 'Há mudanças aqui dentro' : CHANGES[change].label}>
                      {row.folder ? '•' : CHANGES[change].mark}
                    </abbr>
                  )}
                  <button
                    className="file-more"
                    tabIndex={-1}
                    aria-label={`Opções de ${row.name}`}
                    onClick={(event) => {
                      event.stopPropagation()
                      const box = event.currentTarget.getBoundingClientRect()
                      openMenu(row, box.left, box.bottom)
                    }}
                  >
                    ⋯
                  </button>
                </>
              )}
            </li>
          )
          const adding = naming?.action === 'create' && naming.folder === row.path
          return adding ? [item, newRow(row.depth + 1)] : [item]
        })}
      </ul>
      {menu && (
        <div
          className="file-menu"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {(['file', 'folder'] as const).map((kind) => (
            <button
              key={kind}
              role="menuitem"
              onClick={choose(() =>
                onNaming({
                  action: 'create',
                  kind,
                  folder: menu.entry.folder ? menu.entry.path : parentOf(menu.entry.path)
                })
              )}
            >
              {kind === 'file' ? 'Novo arquivo' : 'Nova pasta'}
            </button>
          ))}
          <button
            role="menuitem"
            onClick={choose(() => onNaming({ action: 'rename', path: menu.entry.path }))}
          >
            Renomear
          </button>
          <button role="menuitem" onClick={choose(() => onCopy(menu.entry.path))}>
            Copiar caminho
          </button>
          <button role="menuitem" onClick={choose(() => onRemove(menu.entry))}>
            Apagar {nameOf(menu.entry.path)}
          </button>
        </div>
      )}
    </>
  )
}
