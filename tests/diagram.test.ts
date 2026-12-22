import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { diagram as schema } from '../src/main/ipc/schemas'
import { DiagramStore } from '../src/main/modules/architecture/application/diagram-store'
import { SettingsStore } from '../src/main/modules/settings/infra/settings-store'
import { toArchitecture, type DiagramNode, type Drawing } from '../src/shared/diagram'
import { DIAGRAM_TEMPLATES } from '../src/renderer/src/content/diagram-templates'
import { parseAnswer } from '../src/renderer/src/modules/architecture/model/ai'
import { arrange } from '../src/renderer/src/modules/architecture/model/arrange'
import { checkUseCases, relationFor } from '../src/renderer/src/modules/architecture/model/check'
import {
  addNode,
  align,
  connect,
  moveTo,
  paste,
  pick,
  remove,
  wrap
} from '../src/renderer/src/modules/architecture/model/edit'
import { rectOf } from '../src/renderer/src/modules/architecture/model/geometry'
import { fromMermaid, toMermaid } from '../src/renderer/src/modules/architecture/model/mermaid'
import { planOf } from '../src/renderer/src/modules/architecture/model/simulation'
import { toSvg, wrapText } from '../src/renderer/src/modules/architecture/model/svg'

const part = (id: string, x = 0, y = 0, parent?: string): DiagramNode => ({
  id,
  label: id,
  kind: 'service',
  x,
  y,
  parent
})
const box = (id: string, x: number, y: number, size: number, parent?: string): DiagramNode => ({
  ...part(id, x, y, parent),
  kind: 'group',
  group: 'generic',
  width: size,
  height: size
})
const parentOf = (drawing: Drawing, id: string): string | undefined =>
  drawing.nodes.find((node) => node.id === id)?.parent

test('A peça entra no menor grupo onde cai e sai quando é arrastada para fora', () => {
  let drawing: Drawing = {
    nodes: [box('fora', 0, 0, 900), box('dentro', 50, 50, 400, 'fora')],
    edges: []
  }
  drawing = addNode(drawing, part('api', 100, 100))
  assert.equal(parentOf(drawing, 'api'), 'dentro')

  const rects = new Map(drawing.nodes.map((node) => [node.id, rectOf(node)]))
  rects.set('api', { x: 600, y: 600, width: 170, height: 58 })
  assert.equal(parentOf(moveTo(drawing, rects, new Set(['api'])), 'api'), 'fora')

  // Arrastar o grupo leva a peça, que não muda de grupo
  rects.set('dentro', { x: 2000, y: 0, width: 400, height: 400 })
  rects.set('api', { x: 2050, y: 50, width: 170, height: 58 })
  const moved = moveTo(drawing, rects, new Set(['dentro']))
  assert.equal(parentOf(moved, 'api'), 'dentro')
  assert.equal(parentOf(moved, 'dentro'), undefined)
})

test('Apagar um grupo mantém as peças; apagar uma peça tira as ligações', () => {
  const drawing: Drawing = {
    nodes: [box('a', 0, 0, 900), box('b', 10, 10, 500, 'a'), part('x', 20, 60, 'b'), part('y')],
    edges: [{ id: 'l', from: 'x', to: 'y' }]
  }
  const next = remove(drawing, ['b'])
  assert.equal(parentOf(next, 'x'), 'a')
  assert.equal(next.edges.length, 1)
  assert.equal(remove(drawing, ['x']).edges.length, 0)
})

test('Copiar leva o conteúdo do grupo e as ligações internas, com códigos novos', () => {
  const drawing: Drawing = {
    nodes: [box('g', 0, 0, 500), part('x', 20, 60, 'g'), part('y', 20, 200, 'g'), part('z', 900)],
    edges: [
      { id: '1', from: 'x', to: 'y' },
      { id: '2', from: 'y', to: 'z' }
    ]
  }
  let n = 0
  const { drawing: next, ids } = paste(drawing, pick(drawing, ['g']), 1000, () => `n${n++}`)
  assert.equal(next.nodes.length, 7)
  assert.equal(next.edges.length, 3)
  assert.equal(new Set(next.nodes.map((node) => node.id)).size, 7)
  assert.equal(parentOf(next, ids[1]), ids[0])
})

test('Ligação repetida, em si mesma ou para o nada não entra', () => {
  const drawing: Drawing = {
    nodes: [part('a'), part('b')],
    edges: [{ id: '1', from: 'a', to: 'b' }]
  }
  for (const [from, to] of [
    ['a', 'b'],
    ['a', 'a'],
    ['a', 'nada']
  ]) {
    assert.equal(connect(drawing, { id: '2', from, to }), drawing)
  }
  assert.equal(connect(drawing, { id: '2', from: 'b', to: 'a' }).edges.length, 2)
})

test('Alinhar e distribuir levam junto o conteúdo dos grupos', () => {
  const drawing: Drawing = {
    nodes: [
      part('a', 0, 0),
      box('g', 300, 90, 200),
      part('dentro', 310, 150, 'g'),
      part('c', 900, 30)
    ],
    edges: []
  }
  const top = align(drawing, ['a', 'g', 'c'], 'top')
  assert.deepEqual(
    top.nodes.map((node) => node.y),
    [0, 0, 60, 0]
  )
  const row = align(drawing, ['a', 'g', 'c'], 'row').nodes
  // Vãos iguais: 170 | vão | 200 | vão | 170 dentro de 1070
  assert.deepEqual(
    row.map((node) => node.x),
    [0, 435, 445, 900]
  )
})

test('Agrupar cria a moldura em volta e respeita o grupo de fora', () => {
  const drawing: Drawing = {
    nodes: [box('v', 0, 0, 900), part('a', 50, 80, 'v'), part('b', 50, 200, 'v')],
    edges: []
  }
  const next = wrap(drawing, ['a', 'b'], box('novo', 0, 0, 1))
  assert.equal(parentOf(next, 'a'), 'novo')
  assert.equal(parentOf(next, 'novo'), 'v')
})

test('Organizar não deixa grupos vizinhos nem peças se cruzarem', () => {
  for (const { id, drawing } of DIAGRAM_TEMPLATES) {
    for (const direction of ['TB', 'LR', 'pronto'] as const) {
      const { nodes } = direction === 'pronto' ? drawing() : arrange(drawing(), direction)
      for (const a of nodes) {
        assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y), id)
        for (const b of nodes) {
          if (a.id >= b.id || a.parent !== b.parent) continue
          const [r, s] = [rectOf(a), rectOf(b)]
          const apart =
            r.x + r.width <= s.x ||
            s.x + s.width <= r.x ||
            r.y + r.height <= s.y ||
            s.y + s.height <= r.y
          assert.ok(apart, `${id}: ${a.label} e ${b.label}`)
        }
        const parent = nodes.find((node) => node.id === a.parent)
        if (!parent) continue
        const [inner, outer] = [rectOf(a), rectOf(parent)]
        assert.ok(inner.x >= outer.x && inner.y >= outer.y, id)
        assert.ok(inner.x + inner.width <= outer.x + outer.width, id)
        assert.ok(inner.y + inner.height <= outer.y + outer.height, id)
      }
    }
  }
})

test('Todos os modelos podem ser salvos e os de caso de uso passam na conferência', () => {
  for (const { name, type, drawing } of DIAGRAM_TEMPLATES) {
    const value = {
      id: crypto.randomUUID(),
      name,
      type,
      updatedAt: new Date().toISOString(),
      ...drawing()
    }
    assert.ok(schema.safeParse(value).success, name)
    if (type === 'usecase') assert.deepEqual(checkUseCases(value), [], name)
  }
})

test('O Mermaid exportado volta com as mesmas peças, grupos e ligações', () => {
  const shape = ({ nodes, edges }: Drawing): unknown => {
    const label = (id?: string): string | undefined => nodes.find((node) => node.id === id)?.label
    return {
      nodes: nodes.map((node) => [node.label, node.kind === 'group', label(node.parent)]).sort(),
      edges: edges
        .map((edge) => [label(edge.from), label(edge.to), edge.label ?? '', edge.relation ?? ''])
        .sort()
    }
  }
  for (const { name, type, drawing } of DIAGRAM_TEMPLATES) {
    const original = drawing()
    const back = fromMermaid(toMermaid(original, type))
    assert.deepEqual(shape(back.drawing), shape(original), name)
    // Um “API Gateway” em desenho de software também existe na AWS
    assert.equal(back.type === 'usecase', type === 'usecase', name)
  }
})

test('Lê o Mermaid escrito à mão', () => {
  const { type, drawing } = fromMermaid(`
    \`\`\`mermaid
    %% comentário
    graph LR
      cliente([Cliente]) -->|HTTPS| api[API #quot;nova#quot;]
      subgraph dados [Dados]
        db[(Banco)]
        fila[[Pedidos]]
      end
      api -- grava --> db & fila; fila -.-> worker
      api ==> s3[S3 de fotos]
      classDef azul fill:#00f
    \`\`\``)
  const find = (label: string): DiagramNode => drawing.nodes.find((node) => node.label === label)!
  assert.equal(type, 'aws')
  assert.equal(find('Cliente').kind, 'client')
  assert.equal(find('Banco').kind, 'database')
  assert.equal(find('S3 de fotos').service, 's3')
  assert.equal(find('Banco').parent, find('Dados').id)
  assert.ok(find('API "nova"') && find('worker'))
  assert.deepEqual(
    drawing.edges.map((edge) => [edge.from, edge.to, edge.label, !!edge.dashed]),
    [
      ['cliente', 'api', 'HTTPS', false],
      ['api', 'db', 'grava', false],
      ['api', 'fila', 'grava', false],
      ['fila', 'worker', undefined, true],
      ['api', 's3', undefined, false]
    ]
  )
  assert.throws(() => fromMermaid('sequenceDiagram\n A->>B: oi'), /flowchart/)
  assert.throws(() => fromMermaid('flowchart TD\n a --> \n'), /linha 2/)
  assert.throws(() => fromMermaid('flowchart TD\n subgraph x\n a'), /end/)
})

test('Lê casos de uso em Mermaid', () => {
  const { type, drawing } = fromMermaid(`usecase
    actor cliente("Cliente")
    systemBoundary loja["Loja"]
      comprar("Comprar")
      entrar("Entrar")
    end
    cliente --> comprar
    comprar ..> : include entrar
    actor vip
    vip --|> cliente`)
  assert.equal(type, 'usecase')
  assert.deepEqual(
    drawing.edges.map((edge) => edge.relation),
    ['association', 'include', 'generalization']
  )
  assert.equal(drawing.nodes.find((node) => node.id === 'vip')?.kind, 'actor')
})

test('A conferência aponta ator solto, caso sem ligação e ligação inválida', () => {
  const element = (id: string, kind: DiagramNode['kind'], parent?: string): DiagramNode => ({
    ...part(id, 0, 0, parent),
    kind
  })
  const drawing: Drawing = {
    nodes: [
      { ...box('loja', 0, 0, 500), group: 'system' },
      element('Ana', 'actor'),
      element('Bia', 'actor', 'loja'),
      element('Comprar', 'usecase', 'loja'),
      element('Pagar', 'usecase'),
      element('Solto', 'usecase', 'loja')
    ],
    edges: [
      { id: '1', from: 'Bia', to: 'Comprar', relation: 'include' },
      { id: '2', from: 'Comprar', to: 'Pagar', relation: 'include' }
    ]
  }
  assert.deepEqual(
    checkUseCases(drawing).map((issue) => issue.id),
    ['Ana', 'Bia', 'Pagar', 'Solto', '1']
  )
  assert.equal(relationFor(drawing, 'Ana', 'Comprar'), 'association')
  assert.equal(relationFor(drawing, 'Ana', 'Bia'), 'generalization')
})

test('A resposta da IA vira desenho ou é recusada por inteiro', () => {
  const useCase = parseAnswer(
    'usecase',
    'Aqui está: {"system":"Loja","actors":["Cliente"],"cases":[{"name":"Comprar","goal":"Ter o produto"}],"links":[{"from":"Cliente","to":"Comprar","relation":"association"}]}'
  )
  assert.deepEqual(checkUseCases(useCase), [])
  assert.equal(
    useCase.nodes.find((node) => node.kind === 'usecase')?.details?.goal,
    'Ter o produto'
  )
  const software = parseAnswer(
    'software',
    '{"nodes":[{"name":"API","kind":"service","group":"Backend"},{"name":"Banco","kind":"database"}],"links":[{"from":"API","to":"Banco"}]}'
  )
  assert.equal(software.nodes.find((node) => node.label === 'API')?.parent, 'g0')
  for (const bad of [
    'sem json',
    '{"nodes":[]}',
    '{"nodes":[{"name":"A"}],"links":[{"from":"A","to":"B"}]}'
  ]) {
    assert.throws(() => parseAnswer('software', bad), /inválido/)
  }
})

test('O simulador ignora grupos e mantém as premissas quando o desenho muda', () => {
  const vpc = DIAGRAM_TEMPLATES.find((item) => item.id === 'aws-vpc')!
  const base = { id: 'd', name: 'x', type: 'aws' as const, updatedAt: '' }
  const drawing = vpc.drawing()
  assert.equal(toArchitecture(drawing).nodes.length, 6)
  const first = planOf({ ...base, ...drawing })
  const known = {
    entry: 'web',
    profiles: { aurora: { ...first.profiles[0], ops: 777 } },
    calls: { 'fargate>aurora': 3 }
  }
  const changed = planOf({ ...base, ...remove(drawing, ['elasticache']) }, known)
  const at = changed.graph.nodes.findIndex((node) => node.id === 'aurora')
  assert.equal(changed.profiles[at].ops, 777)
  assert.equal(changed.calls[changed.graph.edges.findIndex((edge) => edge.to === 'aurora')], 3)
})

test('O rascunho antigo vira diagrama uma vez, e cada escopo tem os seus', () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE settings (scope TEXT, key TEXT, value TEXT, PRIMARY KEY (scope, key))')
  const settings = new SettingsStore(db)
  settings.set('p1', 'draft', {
    nodes: [
      { id: 'a', label: 'API', kind: 'service', position: { x: 5, y: 6 } },
      { id: 'b', label: 'Banco', kind: 'database' }
    ],
    edges: [{ from: 'a', to: 'b', label: 'SQL' }]
  })
  const store = new DiagramStore(settings)
  const [draft] = store.list('p1')
  assert.ok(schema.safeParse(draft).success)
  assert.deepEqual([draft.nodes[0].x, draft.edges[0].label], [5, 'SQL'])
  assert.equal(store.list('p1')[0].id, draft.id)
  store.save('p1', { ...draft, id: crypto.randomUUID(), name: 'Outro' })
  assert.deepEqual(
    store.list('p1').map((item) => item.name),
    ['Outro', 'Rascunho']
  )
  store.remove('p1', draft.id)
  assert.equal(store.list('p1').length, 1)
  assert.deepEqual(store.list('home'), [])
})

test('O SVG escapa os textos e quebra nomes compridos', () => {
  const measure = (text: string): number => text.length * 7
  assert.deepEqual(wrapText('Banco de pedidos', 80, measure), ['Banco de', 'pedidos'])
  assert.deepEqual(wrapText('abcdefghij', 35, measure), ['abcde', 'fghij'])
  const colors = {
    canvas: '#fff',
    panel: '#fff',
    text: '#000',
    muted: '#666',
    line: '#ccc',
    edge: '#777',
    accent: '#b00'
  }
  const node = { ...part('a'), label: '<API> & "x"' }
  const { svg } = toSvg([{ node, rect: rectOf(node) }], [], colors, measure)
  assert.ok(svg.includes('&lt;API&gt; &amp; &quot;x&quot;'))
  assert.ok(!svg.includes('<API>'))
})
