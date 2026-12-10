// Selos de não lidos do dock (lib/dock-badge.ts): número no título, soma por app e "99+"
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { titleCount, appBadge, badgeLabel } = await import('../../src/lib/dock-badge.ts')
const { dockAppTitle } = await import('../../src/lib/dock.ts')

const app = (titles, over = {}) => ({
  key: 'exe:c:\\app.exe', name: 'Discord', icon: null, pinned: false, pinId: null, launchable: true,
  windows: titles.map((t, i) => ({ id: 'w' + i, title: t, minimized: false, flashing: false })),
  ...over,
})

test('regra 1: (N) no começo do título, com ou sem "+"', () => {
  assert.equal(titleCount('(3) Discord'), 3)
  assert.equal(titleCount('(12+) WhatsApp'), 12)
  assert.equal(titleCount('(1) Discord | #geral'), 1)
  assert.equal(titleCount('(9999) X'), 9999)
})

test('zero e fora da regra dão null', () => {
  assert.equal(titleCount('(0) X'), null)
  assert.equal(titleCount('Discord'), null)
  assert.equal(titleCount(''), null)
  assert.equal(titleCount('(12345) X'), null) // mais de 4 dígitos não é contador
  assert.equal(titleCount('(3)Discord'), null) // sem espaço depois
  assert.equal(titleCount(' (3) Discord'), null) // precisa estar no começo
})

test('regra 2: Caixa de entrada / Inbox com número', () => {
  assert.equal(titleCount('Caixa de entrada (5) - a@b - Gmail'), 5)
  assert.equal(titleCount('Inbox (1)'), 1)
  assert.equal(titleCount('Inbox (0) - a@b'), null)
  assert.equal(titleCount('Opera GX - Inbox (12) - Outlook'), 12)
})

test('nomes de arquivo e abas comuns não viram selo', () => {
  assert.equal(titleCount('foto (2).png - Fotos'), null)
  assert.equal(titleCount('Sem título (1)'), null)
  assert.equal(titleCount('Documento (2) - Word'), null)
})

test('falso positivo aceito: título que começa com "(N) " conta, mesmo sendo arquivo', () => {
  // A regra 1 não sabe se "(1) foto.png" é um arquivo ou um contador de não lidos; o custo de errar é só um selo a mais
  assert.equal(titleCount('(1) foto.png'), 1)
})

test('appBadge: soma das janelas, null sem número, piscando separado', () => {
  assert.deepEqual(appBadge(app(['(3) Discord', '(2) Discord | #geral'])), { count: 5, flashing: false })
  assert.deepEqual(appBadge(app(['Discord'])), { count: null, flashing: false })
  assert.deepEqual(appBadge(app([])), { count: null, flashing: false })
  const flashing = app(['Discord'])
  flashing.windows[0].flashing = true
  assert.deepEqual(appBadge(flashing), { count: null, flashing: true })
  const both = app(['(4) Discord', 'Discord'])
  both.windows[1].flashing = true
  assert.deepEqual(appBadge(both), { count: 4, flashing: true })
})

test('badgeLabel: o número até 99, "99+" acima', () => {
  assert.equal(badgeLabel(1), '1')
  assert.equal(badgeLabel(99), '99')
  assert.equal(badgeLabel(100), '99+')
  assert.equal(badgeLabel(appBadge(app(['(60) A', '(70) B'])).count), '99+')
})

test('dockAppTitle: "novas" só com número no título', () => {
  assert.equal(dockAppTitle(app(['(3) Discord'])), 'Discord · 3 novas · 1 janela')
  assert.equal(dockAppTitle(app(['(1) Discord', 'Discord'])), 'Discord · 1 nova · 2 janelas')
  assert.equal(dockAppTitle(app(['(80) A', '(40) B'])), 'Discord · 99+ novas · 2 janelas')
  assert.equal(dockAppTitle(app(['Discord'])), 'Discord · 1 janela')
  assert.equal(dockAppTitle(app([])), 'Discord')
})

test('appBadge com notificações do host: o número do título vence, sem ele vale o dos toasts (nunca a soma)', () => {
  assert.deepEqual(appBadge(app(['(3) Discord']), 5), { count: 3, flashing: false }, 'título vence')
  assert.deepEqual(appBadge(app(['Discord']), 5), { count: 5, flashing: false }, 'sem número no título usa os toasts')
  assert.deepEqual(appBadge(app([]), 4), { count: 4, flashing: false }, 'app sem janela (bandeja) usa os toasts')
  assert.deepEqual(appBadge(app(['Discord']), 0), { count: null, flashing: false }, 'zero toasts: sem selo')
  assert.deepEqual(appBadge(app(['Discord'])), { count: null, flashing: false }, 'sem o argumento: igual a antes')
  assert.deepEqual(appBadge(app(['(0) Discord']), 2), { count: 2, flashing: false }, '(0) no título não anuncia nada: usa os toasts')
  assert.deepEqual(appBadge(app(['(2) A', '(1) B']), 9), { count: 3, flashing: false }, 'soma das janelas, sem juntar com os toasts')
})

test('appBadge: toasts inválidos (NaN, negativo, infinito) não viram selo; fracionário arredonda para baixo', () => {
  for (const bad of [Number.NaN, -3, Number.POSITIVE_INFINITY]) assert.equal(appBadge(app(['Discord']), bad).count, null, String(bad))
  assert.equal(appBadge(app(['Discord']), 2.9).count, 2)
})

test('appBadge: piscando continua separado do número, também com toasts', () => {
  const flashing = app(['Discord'])
  flashing.windows[0].flashing = true
  assert.deepEqual(appBadge(flashing, 6), { count: 6, flashing: true })
  assert.deepEqual(appBadge(flashing), { count: null, flashing: true })
})

test('badgeLabel com toasts: 99+', () => {
  assert.equal(badgeLabel(appBadge(app([]), 250).count), '99+')
  assert.equal(badgeLabel(appBadge(app([]), 7).count), '7')
})

test('dockAppTitle com toasts: "N novas" também sem janela e quando o título não anuncia', () => {
  assert.equal(dockAppTitle(app(['Discord']), 3), 'Discord · 3 novas · 1 janela')
  assert.equal(dockAppTitle(app([]), 1), 'Discord · 1 nova')
  assert.equal(dockAppTitle(app([]), 150), 'Discord · 99+ novas')
  assert.equal(dockAppTitle(app([]), 0), 'Discord')
  assert.equal(dockAppTitle(app(['(2) Discord']), 9), 'Discord · 2 novas · 1 janela', 'o título vence na dica também')
})
