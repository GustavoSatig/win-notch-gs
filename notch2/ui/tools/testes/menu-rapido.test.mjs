// Menu rápido (botão direito) enxuto: sem Controle, Ajustes nem Gerenciador. Rodar (em notch2/ui): node --test tools/testes/menu-rapido.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { SIZES, quickMenuWidth } = await import('../../src/lib/notch-modes.ts')
const read = (p) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8')
const menu = read('../../src/components/quick-menu.tsx')
const card = read('../../src/components/quick-menu-card.tsx')
const notch = read('../../src/components/notch.tsx')

test('os itens do menu rápido estão nesta ordem', () => {
  let from = 0
  for (const needle of ['Modo Jogo', 'Foco', 'screen.label', 'Voltar pro centro', 'Virar dock', 'Modo fino', 'Desligar e mais']) {
    const at = menu.indexOf(needle, from)
    assert.ok(at >= 0, `falta "${needle}" na ordem esperada`)
    from = at + needle.length
  }
})

test('o menu rápido não tem Controle, Ajustes nem Gerenciador', () => {
  assert.ok(!/label="(Controle|Ajustes|Gerenciador)"/.test(menu))
  assert.ok(!/\b(onNote|onSettings|onTaskmgr|taskmgrCompact)\b/.test(menu))
  assert.ok(!/\b(onNote|onSettings|taskmgrItem|taskmgrCompact|onTaskmgr)\b/.test(card))
})

test('notch.tsx não monta mais o item Gerenciador do menu rápido', () => {
  assert.ok(!/taskmgrItem|taskmgrCompact|MENU_NARROW_VIEW/.test(notch))
  // com o Modo Jogo ligado por fora (pacote Jogos desligado) o item de sair aparece, e a largura conta com ele
  assert.match(notch, /quickMenuWidth\(\{ multipleScreens: screens\.multiple, moved: placement\.moved, canLayout, canGame: canGame \|\| game \}\)/)
})

test('larguras do menu: 286 no centro, 432 fora do centro, mais 120 por "Virar dock" e por "Outra tela", 38 por ícone (Modo fino e Silêncio sempre)', () => {
  globalThis.window = { innerWidth: 1200 }
  try {
    assert.equal(SIZES.menu.w, 286)
    const base = { multipleScreens: false, moved: false, canLayout: false }
    assert.equal(quickMenuWidth(base), 286 + 76)
    assert.equal(quickMenuWidth({ ...base, moved: true }), 432 + 76)
    assert.equal(quickMenuWidth({ ...base, canLayout: true }), 286 + 120 + 76)
    assert.equal(quickMenuWidth({ ...base, multipleScreens: true }), 286 + 120 + 76)
    assert.equal(quickMenuWidth({ multipleScreens: true, moved: true, canLayout: true }), 286 + 120 + 76 + 38 + 38)
    // sem Modo Jogo (Linux) o menu encolhe o item
    assert.equal(quickMenuWidth({ ...base, canLayout: true, canGame: false }), 286 + 120 + 76 - 116)
    assert.equal(quickMenuWidth({ ...base, canLayout: true, canGame: true }), 286 + 120 + 76)
    // a janela estreita (tamanho G) não muda mais a largura
    window.innerWidth = 782
    assert.equal(quickMenuWidth({ ...base, canLayout: true }), 286 + 120 + 76)
  } finally {
    delete globalThis.window
  }
})

test('o ⏻ do menu rápido é neutro e abre "Desligar e mais" (centrado); fechar o notch saiu do menu rápido', () => {
  assert.match(menu, /<Item icon=\{Power\} label="Desligar e mais"[^>]*onClick=\{onPower\} iconOnly \/>/)
  assert.ok(!/text-rose|rose-500|Fechar notch|onQuit/.test(menu), 'sem vermelho nem "Fechar notch"')
  assert.ok(!/onQuit|type: 'quit'/.test(card), 'o cartão do menu rápido não fecha mais o notch')
  assert.match(card, /onPower=\{onPower\}/)
  assert.match(notch, /onPower=\{\(\) => openMenuAt\(\{ kind: 'power', x: null \}, menuAt\)\}/)
})

test('"Desligar e mais" aberto pelo ⏻ tem a largura do menu rápido, no mínimo: mais estreito, o mouse ficaria fora do cartão novo e o notch fecharia sozinho', () => {
  assert.match(notch, /w: menus\.x === null \? Math\.max\(DOCK_MENU_W, menuW\) : DOCK_MENU_W/)
})
