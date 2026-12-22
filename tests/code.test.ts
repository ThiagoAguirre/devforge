import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parse } from 'yaml'
import type { DiagramNode, Drawing } from '../src/shared/diagram'
import { DIAGRAM_TEMPLATES } from '../src/renderer/src/content/diagram-templates'
import { toCompose } from '../src/renderer/src/modules/architecture/codegen/compose'
import { block, render, text } from '../src/renderer/src/modules/architecture/codegen/hcl'
import { toTerraform } from '../src/renderer/src/modules/architecture/codegen/terraform'

const part = (
  id: string,
  label: string,
  kind: DiagramNode['kind'],
  service?: string
): DiagramNode => ({
  id,
  label,
  kind,
  service,
  x: 0,
  y: 0
})
const link = (from: string, to: string): Drawing['edges'][number] => ({ id: from + to, from, to })
const file = (files: { name: string; content: string }[], name: string): string =>
  files.find((item) => item.name === name)?.content ?? ''

test('O Compose liga o serviço ao banco e não inventa senha', () => {
  const { files } = toCompose(
    {
      nodes: [
        part('a', 'API de Pedidos', 'service'),
        part('b', 'Banco MySQL', 'database'),
        part('c', 'Banco MySQL', 'database'),
        part('q', 'Fila', 'queue', 'sqs')
      ],
      edges: [link('a', 'b'), link('a', 'q')]
    },
    'Loja'
  )
  const { services, volumes } = parse(file(files, 'compose.yaml'))
  assert.deepEqual(Object.keys(services).sort(), [
    'api-de-pedidos',
    'banco-mysql',
    'banco-mysql-2',
    'localstack'
  ])
  const api = services['api-de-pedidos']
  assert.match(
    api.environment.BANCO_MYSQL_URL,
    /^mysql:\/\/app:\$\{MYSQL_PASSWORD:\?.*@banco-mysql:/
  )
  assert.equal(api.environment.AWS_ENDPOINT_URL, 'http://localstack:4566')
  assert.deepEqual(Object.keys(api.depends_on), ['banco-mysql', 'localstack'])
  // Dois bancos iguais não disputam a mesma porta, e nenhuma fica aberta para a rede
  assert.deepEqual(services['banco-mysql-2'].ports, ['127.0.0.1:3307:3306'])
  assert.equal(Object.keys(volumes).length, 2)
  assert.match(file(files, '.env.example'), /^MYSQL_PASSWORD=$/m)
})

test('O Terraform dá só as permissões das ligações desenhadas', () => {
  const { files, notes } = toTerraform(
    {
      nodes: [
        part('f', 'Lambda', 'service', 'lambda'),
        part('t', 'Tabela', 'database', 'dynamodb'),
        part('b', 'Arquivos', 'external', 's3'),
        part('q', 'Fila', 'queue', 'sqs'),
        part('w', 'WAF', 'external', 'waf')
      ],
      edges: [link('f', 't'), link('q', 'f')]
    },
    'Loja'
  )
  const services = file(files, 'services.tf')
  assert.match(services, /aws_dynamodb_table\.tabela\.arn/)
  assert.match(services, /resource "aws_lambda_event_source_mapping" "fila_lambda"/)
  assert.doesNotMatch(services, /s3:GetObject/)
  // Sem banco nem balanceador, não há por que criar uma rede
  assert.equal(file(files, 'network.tf'), '')
  assert.ok(notes.some((note) => note.includes('"WAF"')))
})

test('Um nome não vira código no Terraform', () => {
  assert.equal(text('a ${file("x")} "b" %{ if }'), '"a $${file(\\"x\\")} \\"b\\" %%{ if }"')
  assert.equal(
    render(block('a', ['curto', '1'], ['comprido', '2'], block('b'))),
    'a {\n  curto    = 1\n  comprido = 2\n\n  b {}\n}'
  )
})

test('Todo modelo de arquitetura gera um Compose válido', () => {
  for (const template of DIAGRAM_TEMPLATES.filter((item) => item.type !== 'usecase')) {
    const { files } = toCompose(template.drawing(), template.name)
    const { services } = parse(files[0].content)
    assert.ok(Object.keys(services).length > 0, template.name)
    for (const service of Object.values<{ depends_on?: object }>(services)) {
      for (const name of Object.keys(service.depends_on ?? {})) assert.ok(services[name], name)
    }
  }
})
