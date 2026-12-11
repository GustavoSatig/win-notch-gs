// Arrumação dos Ajustes (AR1): páginas com pai (Uso da IA é aba de Claude), índice da busca com capacidades e a opção do chip de uso só em Faixa
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { SETTING_IDS, SETTINGS_PAGES, navPages, navOwner, pageTabs } = await import('../../src/lib/settings-pages.ts')
const { SETTINGS_INDEX, searchSettings, firstResult } = await import('../../src/lib/settings-index.ts')

test('navPages: sem Uso da IA (é aba de Claude), na ordem da coluna', () => {
  const ids = navPages([]).map((p) => p.id)
  assert.deepEqual(ids, ['general', 'mode', 'closed', 'style', 'keys', 'claude', 'neko', 'modules', 'about'])
  assert.equal(ids.length, 9)
})

test('navPages: as escondidas saem (Teclado sem a tecla Win)', () => {
  assert.ok(!navPages(['keys']).some((p) => p.id === 'keys'))
  assert.equal(navPages(['keys']).length, 8)
  assert.equal(navPages().length, 9, 'sem argumento: nenhuma escondida')
})

test('navOwner: Uso da IA acende Claude; as outras acendem a si mesmas', () => {
  assert.equal(navOwner('usage'), 'claude')
  assert.equal(navOwner('claude'), 'claude')
  for (const p of SETTINGS_PAGES.filter((p) => !p.parent)) assert.equal(navOwner(p.id), p.id)
})

test('pageTabs: Claude e Uso da IA têm as mesmas duas abas; as outras páginas não têm', () => {
  assert.deepEqual(pageTabs('usage').map((p) => p.id), ['claude', 'usage'])
  assert.deepEqual(pageTabs('claude').map((p) => p.id), ['claude', 'usage'])
  assert.equal(pageTabs('claude')[0].tabLabel, 'Integração')
  for (const p of ['general', 'mode', 'closed', 'style', 'keys', 'neko', 'modules', 'about']) assert.deepEqual(pageTabs(p), [], p)
})

test('SETTING_IDS e o índice da busca têm os mesmos ids, e cada entrada aponta para uma página que existe', () => {
  const indexIds = SETTINGS_INDEX.map((e) => e.id)
  assert.deepEqual([...indexIds].sort(), [...SETTING_IDS].sort())
  assert.equal(new Set(SETTING_IDS).size, SETTING_IDS.length, 'sem id repetido')
  const pages = new Set(SETTINGS_PAGES.map((p) => p.id))
  for (const e of SETTINGS_INDEX) assert.ok(pages.has(e.page), `${e.id}: página ${e.page}`)
})

test('busca: linha que depende de capacidade ausente não vira resultado; com a capacidade, acha', () => {
  const without = (cap) => (c) => c !== cap
  assert.equal(searchSettings('miniaturas', [], without('dockThumbs')).entries.length, 0)
  assert.ok(searchSettings('miniaturas').entries.some((e) => e.id === 'mode.thumbnails'))
  assert.equal(searchSettings('selo', [], without('dockBadges')).entries.filter((e) => e.id === 'mode.notifications').length, 0)
  assert.ok(searchSettings('selo').entries.some((e) => e.id === 'mode.notifications'))
  // bandeja: a linha do dock e a do Win+B dependem de `tray`
  const noTray = searchSettings('bandeja', [], without('tray')).entries.map((e) => e.id)
  assert.ok(!noTray.includes('mode.tray') && !noTray.includes('keys.tray'))
  assert.ok(searchSettings('bandeja').entries.some((e) => e.id === 'keys.tray'))
  // sem `dock` nenhuma opção do dock é resultado; Modo (quadros) continua
  const noDock = searchSettings('dock', [], without('dock')).entries.map((e) => e.id)
  assert.ok(!noDock.some((id) => ['mode.openApps', 'mode.openFirst', 'mode.status', 'mode.date', 'mode.dockEdge'].includes(id)))
  assert.ok(noDock.includes('mode.layout'))
  // a barra do Windows e a reserva de espaço também dependem de capacidade
  assert.ok(!searchSettings('barra', [], without('taskbar')).entries.some((e) => e.id === 'mode.hideTaskbar'))
  assert.ok(!searchSettings('reservar', [], without('appBar')).entries.some((e) => e.id === 'mode.reserve'))
})

test('busca: linha travada de capacidade comum (FPS, módulos) continua nos resultados', () => {
  assert.ok(searchSettings('fps', [], (c) => c !== 'fps').entries.some((e) => e.id === 'closed.fps'))
})

test('busca: as opções do dock apontam para os quadros quando a linha não está na tela', () => {
  const byId = Object.fromEntries(SETTINGS_INDEX.map((e) => [e.id, e]))
  for (const id of ['mode.dockEdge', 'mode.reserve', 'mode.openApps', 'mode.openFirst', 'mode.thumbnails', 'mode.notifications', 'mode.status', 'mode.tray', 'mode.date']) {
    assert.equal(byId[id].fallback, 'mode.layout', id)
  }
  assert.equal(byId['mode.layout'].fallback, undefined)
  // o fallback existe como ajuste e fica na mesma página
  for (const e of SETTINGS_INDEX.filter((e) => e.fallback)) assert.equal(byId[e.fallback].page, e.page)
})

test('chip de uso: só uma chave (closed.usage); a busca devolve ela e não usage.showClosed', () => {
  assert.ok(!SETTING_IDS.includes('usage.showClosed'))
  const ids = searchSettings('chip uso').entries.map((e) => e.id)
  assert.ok(ids.includes('closed.usage'))
  assert.ok(!ids.includes('usage.showClosed'))
  assert.equal(searchSettings('barrinhas').entries.filter((e) => e.label.toLowerCase().includes('uso')).length, 1)
  assert.equal(firstResult('chip uso')?.id, 'closed.usage')
})

test('firstResult respeita a capacidade', () => {
  assert.equal(firstResult('miniaturas')?.id, 'mode.thumbnails')
  assert.equal(firstResult('miniaturas', [], (c) => c !== 'dockThumbs'), undefined)
  assert.equal(firstResult('no topo', [], (c) => c !== 'dockTop')?.id !== 'mode.dockEdge', true)
})

test('as palavras do uso continuam achando as linhas que ficaram na aba Uso da IA', () => {
  assert.equal(searchSettings('niveis').entries[0]?.id, 'usage.levels')
  assert.equal(searchSettings('statusline').entries.some((e) => e.id === 'claude.statusLine'), true)
  assert.equal(SETTINGS_PAGES.find((p) => p.id === 'usage')?.parent, 'claude')
})
