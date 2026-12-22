import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { FileEntry } from '@shared/files'
import { Icon } from '../../components/Icon'
import { TerminalView } from '../../components/TerminalView'
import { ErrorBox, Tabs } from '../../components/ui'
import { useAction, useRemote } from '../../lib/remote'
import { EditorPane } from './EditorPane'
import { FileTree, type Naming } from './FileTree'
import { QuickOpen } from './QuickOpen'
import { SearchPanel } from './SearchPanel'
import { parentOf, sessionOf, type EditorSession, type Tab } from './session'
import './editor.css'

const REFRESH_MS = 3000
const CHANGES_MS = 5000

/** Pastas abertas na árvore, lembradas ao trocar de tela. */
const openFolders = new WeakMap<EditorSession, Set<string>>()

function Problem({ session, tab }: { session: EditorSession; tab: Tab }): React.JSX.Element {
  return (
    <div className="code-problem" role="alert">
      <span>
        {tab.problem === 'missing'
          ? 'Este arquivo foi apagado ou mudou de lugar.'
          : 'Outro programa mudou este arquivo, e você tem alterações que não salvou.'}
      </span>
      {tab.problem === 'changed' && (
        <button className="button small" onClick={() => void session.reload(tab.path)}>
          Usar a versão do disco
        </button>
      )}
      <button className="button small" onClick={() => void session.save(tab.path, true)}>
        {tab.problem === 'missing' ? 'Criar de novo' : 'Gravar a minha por cima'}
      </button>
    </div>
  )
}

interface EditorModuleProps {
  projectId: string
  folder: string
}

export function EditorModule({ projectId, folder }: EditorModuleProps): React.JSX.Element {
  const session = useMemo(() => sessionOf(projectId, folder), [projectId, folder])
  const { tabs, active, error, jumps } = useSyncExternalStore(session.subscribe, session.get)
  const [side, setSide] = useState<'files' | 'search'>('files')
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => openFolders.get(session) ?? new Set()
  )
  const [selected, setSelected] = useState<string | null>(active)
  const [naming, setNaming] = useState<Naming | null>(null)
  const [picking, setPicking] = useState(false)
  const [terminal, setTerminal] = useState(false)
  const action = useAction()
  const strip = useRef<HTMLDivElement>(null)

  const loadFolders = useCallback(
    () => window.devforge.files.list(projectId, ['', ...expanded]),
    [projectId, expanded]
  )
  const loadChanges = useCallback(() => window.devforge.files.changes(projectId), [projectId])
  const tree = useRemote(loadFolders, REFRESH_MS)
  const changes = useRemote(loadChanges, CHANGES_MS)
  const tab = tabs.find((item) => item.path === active)

  const expand = (next: ReadonlySet<string>): void => {
    openFolders.set(session, new Set(next))
    setExpanded(next)
  }
  const expandTo = (path: string): void => {
    const next = new Set(expanded)
    for (let up = parentOf(path); up !== ''; up = parentOf(up)) next.add(up)
    if (next.size !== expanded.size) expand(next)
  }
  const show = (path: string): void => {
    expandTo(path)
    setSelected(path)
  }
  const refresh = async (): Promise<void> => {
    await Promise.all([tree.reload(), changes.reload()])
  }
  const save = async (path: string): Promise<void> => {
    if (await session.save(path)) await changes.reload()
  }
  const close = (path: string): void => {
    const target = tabs.find((item) => item.path === path)
    if (
      target?.dirty &&
      !window.confirm(`Fechar ${target.name} e perder as alterações que você não salvou?`)
    )
      return
    session.close(path)
  }

  const name = async (typed: string): Promise<void> => {
    if (!naming) return
    setNaming(null)
    const within = naming.action === 'create' ? naming.folder : parentOf(naming.path)
    const path = within ? `${within}/${typed}` : typed
    if (naming.action === 'rename') {
      if (!(await action.run(window.devforge.files.move(projectId, naming.path, path)))) return
      session.moved(naming.path, path)
    } else {
      const isFolder = naming.kind === 'folder'
      if (!(await action.run(window.devforge.files.create(projectId, path, isFolder)))) return
      if (!isFolder) void session.open(path)
    }
    setSelected(path)
    await refresh()
  }

  const remove = async (entry: FileEntry): Promise<void> => {
    const unsaved = session.dirtyIn(entry.path).length > 0
    const question = `Mandar ${entry.name}${entry.folder ? ' e tudo que está dentro' : ''} para a lixeira?`
    if (!window.confirm(unsaved ? `${question} Há alterações não salvas.` : question)) return
    if (!(await action.run(window.devforge.files.remove(projectId, entry.path)))) return
    session.closeIn(entry.path)
    setSelected(null)
    await refresh()
  }

  const create = (kind: 'file' | 'folder'): void => {
    const entry = Object.values(tree.data ?? {})
      .flat()
      .find((item) => item.path === selected)
    const target = !entry ? '' : entry.folder ? entry.path : parentOf(entry.path)
    if (target && !expanded.has(target)) expand(new Set([...expanded, target]))
    setSide('files')
    setNaming({ action: 'create', folder: target, kind })
  }

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const loop = async (): Promise<void> => {
      if (!document.hidden) await session.check()
      timer = setTimeout(loop, REFRESH_MS)
    }
    void loop()
    return () => clearTimeout(timer)
  }, [session])

  useEffect(() => {
    strip.current?.querySelector('.selected')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  // Valem na tela toda, também com o cursor na árvore
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = `${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`
      const shortcuts: Record<string, () => void> = {
        s: () => active && void save(active),
        'shift+s': () => void session.saveAll().then(changes.reload),
        p: () => setPicking(true),
        'shift+f': () => setSide('search'),
        'shift+e': () => setSide('files'),
        w: () => active && close(active),
        j: () => setTerminal((open) => !open)
      }
      // O terminal usa Ctrl+W, Ctrl+P e outros para ele
      const inTerminal = event.target instanceof Element && event.target.closest('.terminal-body')
      if (!shortcuts[key] || (inTerminal && key !== 'j')) return
      event.preventDefault()
      event.stopPropagation()
      shortcuts[key]()
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  })

  return (
    <>
      <ErrorBox>{action.error ?? tree.error ?? error}</ErrorBox>
      <div className="code-studio">
        <aside className="panel code-side">
          <div className="code-side-top">
            <Tabs
              label="Painel lateral"
              active={side}
              onSelect={setSide}
              tabs={[
                { id: 'files', label: 'Arquivos' },
                { id: 'search', label: 'Buscar' }
              ]}
            />
            {side === 'files' && (
              <span>
                <button
                  className="icon-button"
                  aria-label="Novo arquivo"
                  title="Novo arquivo"
                  onClick={() => create('file')}
                >
                  <Icon name="plus" size={15} />
                </button>
                <button
                  className="icon-button"
                  aria-label="Nova pasta"
                  title="Nova pasta"
                  onClick={() => create('folder')}
                >
                  <Icon name="folder" size={15} />
                </button>
              </span>
            )}
          </div>
          {side === 'files' ? (
            <FileTree
              folders={tree.data ?? {}}
              changes={changes.data ?? {}}
              expanded={expanded}
              selected={selected}
              naming={naming}
              onSelect={setSelected}
              onToggle={(path) => {
                const next = new Set(expanded)
                if (!next.delete(path)) next.add(path)
                expand(next)
              }}
              onOpen={(path, preview) => void session.open(path, { preview })}
              onNaming={(next) => {
                if (next?.action === 'create' && next.folder && !expanded.has(next.folder))
                  expand(new Set([...expanded, next.folder]))
                setNaming(next)
              }}
              onName={(typed) => void name(typed)}
              onRemove={(entry) => void remove(entry)}
              onCopy={(path) => void navigator.clipboard.writeText(path)}
            />
          ) : (
            <SearchPanel
              projectId={projectId}
              onOpen={(path, place) => {
                show(path)
                void session.open(path, { preview: true, place })
              }}
            />
          )}
        </aside>
        <section className="panel code-main" aria-label="Arquivos abertos">
          <div className="code-top">
            <div className="query-tabs" ref={strip}>
              {tabs.map((item) => (
                <div
                  key={item.path}
                  className={`${item.path === active ? 'selected' : ''} ${item.preview ? 'preview' : ''} ${item.problem === 'missing' ? 'missing' : ''}`}
                  onAuxClick={(event) => event.button === 1 && close(item.path)}
                >
                  <button
                    title={item.path}
                    aria-current={item.path === active}
                    onClick={() => {
                      session.activate(item.path)
                      show(item.path)
                    }}
                    onDoubleClick={() => session.pin(item.path)}
                  >
                    {item.name}
                    {item.dirty && <span aria-label="não salvo"> ●</span>}
                  </button>
                  <button aria-label={`Fechar ${item.name}`} onClick={() => close(item.path)}>
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button className="text-button" title="Ctrl+P" onClick={() => setPicking(true)}>
              Abrir
            </button>
            <button
              className="text-button"
              title="Ctrl+J"
              aria-pressed={terminal}
              onClick={() => setTerminal(!terminal)}
            >
              Terminal
            </button>
            <button
              className="button small"
              title="Ctrl+S"
              disabled={!tab?.dirty}
              onClick={() => tab && void save(tab.path)}
            >
              Salvar
            </button>
          </div>
          {tab?.problem && <Problem session={session} tab={tab} />}
          {tab?.body === 'text' && <EditorPane session={session} tab={tab} jumps={jumps} />}
          {tab?.body === 'image' && (
            <div className="code-image">
              <img src={tab.detail} alt={tab.name} />
            </div>
          )}
          {tab?.body === 'notice' && <p className="hint pad">{tab.detail}</p>}
          {!tab && (
            <div className="code-empty">
              <h2>Escolha um arquivo</h2>
              <dl>
                <dt>Ctrl+P</dt>
                <dd>Abrir pelo nome</dd>
                <dt>Ctrl+Shift+F</dt>
                <dd>Buscar em todos os arquivos</dd>
                <dt>Ctrl+S</dt>
                <dd>Salvar</dd>
                <dt>Ctrl+J</dt>
                <dd>Mostrar o terminal</dd>
                <dt>F1</dt>
                <dd>Ver todos os comandos do editor</dd>
              </dl>
            </div>
          )}
          {terminal && (
            <div className="code-terminal">
              <TerminalView projectId={projectId} target="shell" />
            </div>
          )}
        </section>
      </div>
      {picking && (
        <QuickOpen
          projectId={projectId}
          onClose={() => setPicking(false)}
          onOpen={(path) => {
            setPicking(false)
            setSide('files')
            show(path)
            void session.open(path)
          }}
        />
      )}
    </>
  )
}
