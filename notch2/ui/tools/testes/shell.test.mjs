// Destinos dos botões do notch (lib/shell.ts): o que o painel mostra para cada destino da seção 5 do doc de Modos
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { panelView } = await import('../../src/lib/shell.ts')

const NOTHING = { tab: null, notices: false, appsPane: null, calendar: false, agents: false, media: false, notes: false, tasks: false, settings: null, background: false, printer: false, windows: false }
const v = (o) => ({ ...NOTHING, ...o })

test('partes do host (tecla Win) continuam iguais', () => {
  assert.deepEqual(panelView('apps', true), v({ tab: 'apps', appsPane: 'windows' }))
  assert.deepEqual(panelView('tray', true), v({ tab: 'apps', appsPane: 'tray' }))
  assert.deepEqual(panelView('device', true), v({ tab: 'device' }))
  assert.deepEqual(panelView('notices', true), v({ notices: true }))
  assert.deepEqual(panelView('windows', true), v({ windows: true }))
})

test('abas: fila e Agora (limite e música); agentes é uma tela dentro da Agora', () => {
  assert.deepEqual(panelView('agents', true), v({ tab: 'now', agents: true }))
  assert.deepEqual(panelView('agents', false), v({ tab: 'now', agents: true }), 'não depende do módulo Agenda')
  assert.deepEqual(panelView('queue', true), v({ tab: 'queue' }))
  assert.deepEqual(panelView('now', true), v({ tab: 'now' }))
})

test('notas: tela dentro da aba Agora, sem depender de módulo', () => {
  assert.deepEqual(panelView('notes', true), v({ tab: 'now', notes: true }))
  assert.deepEqual(panelView('notes', false), v({ tab: 'now', notes: true }))
})

test('tarefas: tela Hoje dentro da aba Agora, sem depender de módulo', () => {
  assert.deepEqual(panelView('tasks', true), v({ tab: 'now', tasks: true }))
  assert.deepEqual(panelView('tasks', false), v({ tab: 'now', tasks: true }))
})

test('hora: Agenda na aba Agora; sem o módulo Agenda, Ajustes › Módulos', () => {
  assert.deepEqual(panelView('calendar', true), v({ tab: 'now', calendar: true }))
  assert.deepEqual(panelView('calendar', false), v({ settings: 'modules' }))
})

test('CPU/RAM: aba Controle com pedido de Segundo plano', () => {
  assert.deepEqual(panelView('background', true), v({ tab: 'device', background: true }))
})

test('impressora: aba Controle com pedido da tela da impressora', () => {
  assert.deepEqual(panelView('printer', true), v({ tab: 'device', printer: true }))
})

test('uso da IA: página dos Ajustes, sem trocar de aba', () => {
  assert.deepEqual(panelView({ settings: 'usage' }, true), v({ settings: 'usage' }))
  assert.deepEqual(panelView({ settings: 'modules' }, false), v({ settings: 'modules' }))
})
