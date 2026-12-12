// Recentes no menu dos apps do dock (jump list): as funções puras de lib/dock.ts (altura do menu, quantas linhas cabem, limpeza da lista do host),
// a capacidade dockJump e os contratos (nada de caminho na interface)
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { dockMenuHeight, dockJumpFit, parseDockJumpItems, DOCK_MENU_MAX_H, DOCK_JUMP_MAX, DOCK_JUMP_ROW_H, DOCK_MENU_MAX_WINDOWS } = await import('../../src/lib/dock.ts')
const { MENU_HEADER_H, MENU_ROW_H } = await import('../../src/lib/menu-confirm.ts')
const { can, DEFAULT_CAPABILITIES } = await import('../../src/lib/capabilities.ts')

const app = (windows = 0) => ({
  key: 'exe:c:\\teste\\app.exe',
  name: 'App de teste',
  icon: null,
  pinned: true,
  pinId: null,
  launchable: true,
  windows: Array.from({ length: windows }, (_, i) => ({ id: `w${i}`, title: `Janela ${i}`, minimized: false, flashing: false })),
})

// Altura de cada tamanho da janela do host (px de CSS): M = 420, G = 365
const VIEW_M = { h: 420 }
const VIEW_G = { h: 365 }
// Quanto cabe de cartão em cima do dock: a janela menos a folga de baixo (6), o dock (40), o vão (8) e a margem do brilho (30)
const cardMax = (view) => view.h - 6 - 40 - 8 - 30

test('dockMenuHeight sem recentes: título, janelas e ações (as medidas de sempre, com os vãos de cada linha)', () => {
  assert.equal(dockMenuHeight(app(0)), 16 + MENU_HEADER_H + MENU_ROW_H + 4, 'sem janela: título + ações')
  assert.equal(dockMenuHeight(app(1)), 16 + MENU_HEADER_H + MENU_ROW_H + MENU_ROW_H + 8, '1 janela')
  assert.equal(dockMenuHeight(app(4)), 16 + MENU_HEADER_H + 4 * MENU_ROW_H + MENU_ROW_H + 20, '4 janelas: 6 filhos, 5 vãos')
  assert.equal(dockMenuHeight(app(6)), 16 + MENU_HEADER_H + 4 * MENU_ROW_H + 12 + MENU_ROW_H + 24, '6 janelas: "e mais 2" também entra')
  assert.equal(dockMenuHeight(app(2), 0), dockMenuHeight(app(2)), 'recentes = 0 é o mesmo que sem o argumento')
})

test('dockMenuHeight com recentes: rótulo de 16 px + uma linha de 28 px por item, mais o vão de cada filho', () => {
  assert.equal(DOCK_JUMP_ROW_H, MENU_ROW_H)
  // sem janela: título, rótulo, N linhas, ações
  assert.equal(dockMenuHeight(app(0), 1), 16 + MENU_HEADER_H + 16 + 1 * 28 + MENU_ROW_H + 3 * 4)
  assert.equal(dockMenuHeight(app(0), 5), 16 + MENU_HEADER_H + 16 + 5 * 28 + MENU_ROW_H + 7 * 4)
  // cada linha a mais custa 28 + 4
  for (let n = 1; n < DOCK_JUMP_MAX; n++) assert.equal(dockMenuHeight(app(2), n + 1) - dockMenuHeight(app(2), n), 32)
  // a seção inteira (1ª linha) custa o rótulo, a linha e dois vãos
  assert.equal(dockMenuHeight(app(2), 1) - dockMenuHeight(app(2), 0), 16 + 28 + 8)
})

test('dockMenuHeight: nunca passa de 380 e recentes de mais ou inválidos são limitados', () => {
  assert.equal(DOCK_MENU_MAX_H, 380)
  for (const windows of [0, 1, 4, 9]) for (const rows of [0, 3, 5, 99]) assert.ok(dockMenuHeight(app(windows), rows) <= DOCK_MENU_MAX_H, `${windows} janelas, ${rows} recentes`)
  assert.equal(dockMenuHeight(app(1), 99), dockMenuHeight(app(1), DOCK_JUMP_MAX), 'passou de 5: conta 5')
  assert.equal(dockMenuHeight(app(1), -3), dockMenuHeight(app(1), 0))
  assert.equal(dockMenuHeight(app(1), Number.NaN), dockMenuHeight(app(1), 0))
  // 4 janelas + "e mais" + 5 recentes pede mais que 380: o teto vale (a interface só mostra o que cabe, ver dockJumpFit)
  assert.equal(dockMenuHeight(app(DOCK_MENU_MAX_WINDOWS + 2), 5), DOCK_MENU_MAX_H)
})

test('dockJumpFit: até 5 linhas e só o que cabe na altura da janela; sem espaço para uma, nenhuma', () => {
  assert.equal(dockJumpFit(app(0), 5, VIEW_M), 5)
  assert.equal(dockJumpFit(app(0), 3, VIEW_M), 3, 'menos itens que o teto: os que vieram')
  assert.equal(dockJumpFit(app(0), 0, VIEW_M), 0)
  assert.equal(dockJumpFit(app(0), 12, VIEW_M), 5, 'o host nunca manda mais de 5, mas a conta nunca passa de 5')
  assert.equal(dockJumpFit(app(0), Number.NaN, VIEW_M), 0)
  // o menu com as linhas escolhidas cabe no cartão; com mais uma linha não caberia
  for (const view of [VIEW_M, VIEW_G]) {
    for (const windows of [0, 1, 2, 3, 4, 6]) {
      const rows = dockJumpFit(app(windows), 5, view)
      assert.ok(dockMenuHeight(app(windows), rows) <= cardMax(view), `${windows} janelas, janela de ${view.h}: ${rows} linhas cabem`)
      if (rows < 5 && rows > 0) assert.ok(dockMenuHeight(app(windows), rows + 1) > cardMax(view) || rows + 1 > 5, `${windows} janelas, janela de ${view.h}: uma linha a mais não caberia`)
    }
  }
  // 4 janelas + "e mais" (222 px sem recentes; cada linha custa 32 e a seção mais 20): no tamanho G cabe uma linha; no M, duas
  assert.equal(dockJumpFit(app(6), 5, VIEW_G), 1)
  assert.equal(dockJumpFit(app(6), 5, VIEW_M), 2)
  // 4 janelas sem "e mais" (206 px): G = 1 linha, M = 3
  assert.equal(dockJumpFit(app(4), 5, VIEW_G), 1)
  assert.equal(dockJumpFit(app(4), 5, VIEW_M), 3)
  // janela minúscula: a seção some em vez de passar da região
  assert.equal(dockJumpFit(app(4), 5, { h: 200 }), 0)
})

test('cena do plano: 4 janelas + 5 recentes dentro da região nos dois tamanhos da janela', () => {
  for (const view of [VIEW_M, VIEW_G]) {
    const rows = dockJumpFit(app(4), 5, view)
    assert.ok(rows >= 1, `janela de ${view.h}: ao menos 1 recente`)
    assert.ok(dockMenuHeight(app(4), rows) <= cardMax(view))
  }
})

test('parseDockJumpItems: só id e nome em texto, no máximo 5, sem repetir id, sem controle no nome, ícone só chave app:', () => {
  const good = (n) => ({ id: `j1-${n}`, name: `Arquivo ${n}.txt`, icon: 'app:jump:txt' })
  assert.deepEqual(parseDockJumpItems([good(1), good(2)]), [good(1), good(2)])
  assert.equal(parseDockJumpItems(Array.from({ length: 9 }, (_, i) => good(i))).length, DOCK_JUMP_MAX, 'teto de 5')
  for (const junk of [null, undefined, 'x', 7, {}, true]) assert.deepEqual(parseDockJumpItems(junk), [], `lixo: ${String(junk)}`)
  const mixed = parseDockJumpItems([null, 3, 'a', { id: 1, name: 'x' }, { id: 'a' }, { name: 'sem id' }, { id: '', name: 'vazio' }, { id: 'j1-1', name: '   ' }, good(7)])
  assert.deepEqual(mixed, [good(7)], 'só o item inteiro passa')
  assert.deepEqual(parseDockJumpItems([good(1), good(1)]).length, 1, 'id repetido entra uma vez')
  assert.equal(parseDockJumpItems([{ id: 'j1-1', name: 'a\u0000b\nc\u007fd', icon: null }])[0].name, 'a b c d', 'controle vira espaço')
  assert.equal(parseDockJumpItems([{ id: 'j1-1', name: 'x'.repeat(500), icon: null }])[0].name.length, 200, 'nome comprido é cortado')
  assert.equal(parseDockJumpItems([{ id: 'x'.repeat(65), name: 'a', icon: null }]).length, 0, 'id absurdo é descartado')
  assert.equal(parseDockJumpItems([{ id: 'a', name: 'a', icon: 'http://x/y.png' }])[0].icon, null, 'ícone que não é chave app: vira null')
  assert.equal(parseDockJumpItems([{ id: 'a', name: 'a', icon: 42 }])[0].icon, null)
  assert.equal(parseDockJumpItems([{ id: 'a', name: 'a' }])[0].icon, null, 'ícone ausente = null')
})

test('parseDockJumpItems: o item só tem id, name e icon (nenhum caminho, mesmo que o host mande)', () => {
  const [item] = parseDockJumpItems([{ id: 'j1-1', name: 'a.txt', icon: null, path: 'C:\\Users\\x\\a.txt', linkPath: 'C:\\x', pidl: [1, 2] }])
  assert.deepEqual(Object.keys(item).sort(), ['icon', 'id', 'name'])
})

test('capacidade dockJump: ausente vale "sim" (host antigo não responde e a seção nunca aparece); false explícito desliga', () => {
  assert.equal(can(DEFAULT_CAPABILITIES, 'dockJump'), true)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockJump: false } }, 'dockJump'), false)
  assert.equal(can({ ...DEFAULT_CAPABILITIES, caps: { dockJump: true } }, 'dockJump'), true)
})

test('contratos: mensagens dockJump, dockJumpOpen e dockJumpList; capacidade dockJump false no host Linux', () => {
  const messages = readFileSync(new URL('../../src/contracts/messages.ts', import.meta.url), 'utf8')
  assert.match(messages, /type: 'dockJumpList'; key: string; items: unknown\[\]/)
  assert.match(messages, /type: 'dockJump'; key: string \}/)
  assert.match(messages, /type: 'dockJumpOpen'; key: string; id: string \}/)
  const linux = readFileSync(new URL('../../../linux/capabilities.js', import.meta.url), 'utf8')
  assert.match(linux, /dockJump: false/)
  const hook = readFileSync(new URL('../../src/hooks/use-dock-jump.ts', import.meta.url), 'utf8')
  assert.match(hook, /send\(\{ type: 'dockJump', key \}\)/)
  const dock = readFileSync(new URL('../../src/hooks/use-dock.ts', import.meta.url), 'utf8')
  assert.match(dock, /send\(\{ type: 'dockJumpOpen', key, id \}\)/)
  // o menu manda só chave do app e id da lista: nenhum caminho, nome ou ícone vai ao host
  const menu = readFileSync(new URL('../../src/components/dock-app-menu.tsx', import.meta.url), 'utf8')
  assert.match(menu, /actions\.jumpOpen\(app\.key, item\.id\)/)
})
