import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { knownValue, applyDefaults } from '../src/main/modules/docker/domain/compose'
import { suggestConnection } from '../src/main/modules/database/domain/suggest-connection'
import { record, redo, undo, type History } from '../src/renderer/src/lib/history'
import { isDangerous } from '../src/renderer/src/lib/sql'
import { matches, serviceOf, SERVICES } from '../src/renderer/src/modules/architecture/services'

test('Avisa antes de comandos que alcançam a tabela inteira', () => {
  for (const sql of [
    'DELETE FROM pedidos',
    'delete from pedidos where 1=1',
    'DELETE FROM pedidos WHERE (1 = 1)',
    'DELETE FROM pedidos WHERE true',
    'DELETE FROM pedidos WHERE id = 3 OR 1=1',
    "DELETE FROM pedidos WHERE 'a' = 'a'",
    'DELETE FROM pedidos WHERE id = id',
    'UPDATE pedidos SET total = (SELECT max(total) FROM itens WHERE itens.id = 1)',
    "UPDATE pedidos SET nota = 'where'",
    'UPDATE pedidos SET nota = 1 -- where id = 1',
    'UPDATE pedidos SET a = 1 WHERE 1=1 RETURNING id',
    'ALTER TABLE pedidos DROP COLUMN total',
    'alter table pedidos drop total',
    'DROP TABLE pedidos',
    '/* limpeza */ TRUNCATE pedidos',
    'SELECT 1; DELETE FROM pedidos',
    'WITH x AS (DELETE FROM pedidos RETURNING *) SELECT * FROM x WHERE id = 1',
    'WITH x AS (SELECT 1) UPDATE pedidos SET a = 1',
    'EXPLAIN ANALYZE DELETE FROM pedidos'
  ])
    assert.equal(isDangerous(sql), true, sql)
})

test('Não avisa à toa em leituras e alterações com filtro', () => {
  for (const sql of [
    'SELECT * FROM pedidos FOR UPDATE',
    'SELECT * FROM pedidos FOR NO KEY UPDATE',
    'DELETE FROM pedidos WHERE id = 1',
    'DELETE FROM pedidos WHERE 1=1 AND id = 3',
    'DELETE FROM pedidos WHERE (id = 1 OR id = 2)',
    'DELETE FROM pedidos WHERE id BETWEEN 1 AND 5',
    'DELETE FROM pedidos WHERE id IN (SELECT id FROM antigos)',
    "SELECT 'drop table x; delete from y'",
    'INSERT INTO t (a) VALUES (1) ON CONFLICT (a) DO UPDATE SET a = 2',
    'CREATE TABLE a (b int REFERENCES c (id) ON UPDATE CASCADE ON DELETE SET NULL)',
    'ALTER TABLE pedidos ALTER COLUMN total DROP NOT NULL',
    'ALTER TABLE pedidos ADD COLUMN nota text',
    'WITH x AS (SELECT 1) UPDATE pedidos SET a = 1 WHERE id = 1'
  ])
    assert.equal(isDangerous(sql), false, sql)
})

test('Entende aspas de cada banco ao procurar comandos perigosos', () => {
  assert.equal(isDangerous("UPDATE t SET a = 'x\\' where id = 1'", 'mysql'), true)
  assert.equal(isDangerous("UPDATE t SET a = 'x\\' where id = 1", 'postgres'), false)
  assert.equal(isDangerous('UPDATE t SET a = 1 # where id = 1', 'mysql'), true)
  assert.equal(isDangerous('DELETE FROM `where`', 'mysql'), true)
  assert.equal(isDangerous('DO $$ texto $$'), false)
})

test('Variável do Compose sem valor não vira senha', () => {
  const compose = (environment: string): string =>
    `services:\n  banco:\n    image: postgres:16\n    ports: ["5432:5432"]\n    environment:\n${environment}`
  const unknown = suggestConnection(
    compose('      POSTGRES_USER: loja\n      POSTGRES_PASSWORD: ${DB_SENHA}\n')
  )!
  assert.equal(unknown.password, '')
  assert.equal(unknown.database, 'loja')
  assert.deepEqual(unknown.missing, ['password'])

  const listed = suggestConnection(
    compose('      - POSTGRES_USER=${DB_USER}\n      - POSTGRES_PASSWORD=$DB_SENHA\n')
  )!
  assert.deepEqual(listed.missing, ['user', 'password', 'database'])

  const complete = suggestConnection(
    compose('      POSTGRES_PASSWORD: ${DB_SENHA:-segredo}\n      POSTGRES_DB: loja\n')
  )!
  assert.equal(complete.password, 'segredo')
  assert.equal(complete.user, 'postgres')
  assert.deepEqual(complete.missing, [])
})

test('Interpola variáveis do Compose como o Docker', () => {
  assert.equal(knownValue('a$$b'), 'a$b')
  assert.equal(knownValue('${A-x}'), 'x')
  assert.equal(knownValue('${A:?obrigatória}'), null)
  assert.equal(applyDefaults('loja/api:${TAG}'), 'loja/api:TAG')
})

test('Desfazer volta passo a passo e junta a digitação seguida', () => {
  let history: History<string> = { past: [], future: [] }
  history = record(history, 'a')
  history = record(history, 'b', 'nome', 1000)
  history = record(history, 'bc', 'nome', 1200)
  history = record(history, 'bcd', 'nome', 5000)
  assert.deepEqual(history.past, ['a', 'b', 'bcd'])

  const back = undo(history, 'fim')!
  assert.equal(back.value, 'bcd')
  assert.equal(redo(back.history, back.value)!.value, 'fim')
  // Uma mudança nova descarta o que dava para refazer
  assert.equal(redo(record(back.history, 'bcd'), 'novo'), null)
  assert.equal(undo({ past: [], future: [] }, 'x'), null)
})

test('O ícone segue o serviço, não uma palavra solta no nome', () => {
  const id = (label: string, service?: string): string | undefined =>
    serviceOf({ label, service })?.id
  assert.equal(id('Gateway de pagamento'), undefined)
  assert.equal(id('Relatórios do S3'), undefined)
  assert.equal(id('API Gateway'), 'api-gateway')
  assert.equal(id('Lambda da API'), 'lambda')
  assert.equal(id('SQS · Falhas'), 'sqs')
  assert.equal(id('Processa pedidos', 'lambda'), 'lambda')
})

test('O catálogo da AWS não repete serviço e reconhece cada nome', () => {
  assert.equal(new Set(SERVICES.map((item) => item.id)).size, SERVICES.length)
  for (const { id, label, names } of SERVICES) {
    for (const name of [label, ...names]) assert.equal(serviceOf({ label: name })?.id, id, name)
  }
  const search = (text: string): string[] =>
    SERVICES.filter((item) => matches(item, text)).map((item) => item.id)
  assert.deepEqual(search(' Balancer '), ['alb', 'nlb'])
  assert.deepEqual(search('route53'), ['route53'])
})

test('Todo serviço do catálogo tem o ícone oficial', () => {
  const icons = readdirSync(join('src', 'renderer', 'src', 'assets', 'aws'))
  assert.deepEqual(icons.sort(), SERVICES.map((item) => item.id + '.svg').sort())
})
