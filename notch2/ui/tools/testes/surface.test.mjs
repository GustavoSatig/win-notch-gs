// Prioridade da superfície (lib/surface.ts): base, cartão e trecho de aviso do dock nos dois modos
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'

const { resolveSurface, SELF_CARDS } = await import('../../src/lib/surface.ts')
const { NO_AUTO_OPEN } = await import('../../src/lib/notch-modes.ts')

const NONE = {
  layout: 'notch', variant: { notch: 'strip', dock: 'full' }, thin: false, floating: false, dragging: false,
  game: false, focusRunning: false, claudeActive: false, dockPeek: false, attention: false,
  open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, appPeek: false, request: 'none', done: 'none',
  meeting: false, reminder: false, sent: false, focusDone: false, keyOsd: false, phoneClip: false, screenshot: false, battery: false, usage: false, summary: false, printer: false, remotePower: false, screenView: false, screenCard: false, shortcutCard: false, scriptNotice: false, news: false, quiet: false, held: false,
}
const s = (o) => resolveSurface({ ...NONE, ...o })
const dockNeko = { layout: 'dock', variant: { notch: 'strip', dock: 'neko' } }
const notchNeko = { variant: { notch: 'neko', dock: 'full' } }

test('Notch em repouso: faixa; Neko pendurado só sem nada acontecendo', () => {
  assert.deepEqual(s({}), { rest: 'strip', card: null, dockNotice: null, dockVisible: false })
  assert.equal(s(notchNeko).rest, 'neko')
  for (const busy of [{ game: true }, { focusRunning: true }, { claudeActive: true }, { floating: true }, { dragging: true }]) {
    assert.equal(s({ ...notchNeko, ...busy }).rest, 'strip', JSON.stringify(busy))
  }
})

test('pedido do Claude passa na frente dos menus e do painel', () => {
  assert.equal(s({ menu: true, request: 'permission' }).card, 'permission')
  assert.equal(s({ appMenu: true, request: 'question' }).card, 'question')
  assert.equal(s({ trayMenu: true, request: 'question', open: true }).card, 'panel')
  assert.equal(s({ menu: true }).card, 'menu')
  assert.equal(s({ appMenu: true, open: true }).card, 'appMenu')
  assert.equal(s({ trayMenu: true, open: true }).card, 'trayMenu')
  assert.equal(s({ powerMenu: true, open: true }).card, 'powerMenu')
  assert.equal(s({ powerMenu: true, request: 'question' }).card, 'question')
})

test('painel aberto passa na frente de pergunta e permissão', () => {
  assert.equal(s({ open: true, request: 'question' }).card, 'panel')
})

test('Modo Jogo: nenhum aviso do Claude aparece sozinho', () => {
  assert.equal(s({ game: true, request: 'permission' }).card, null)
  assert.equal(s({ game: true, done: 'next' }).card, null)
  assert.equal(s({ game: true, sent: true }).card, null)
  assert.equal(s({ game: true, meeting: true }).card, 'meeting')
  // como antes da 2A: com pedido na fila os menus não abrem, nem no Modo Jogo
  assert.equal(s({ game: true, request: 'permission', menu: true }).card, null)
})

test('ordem dos avisos no Modo Notch', () => {
  assert.equal(s({ request: 'question', done: 'plain' }).card, 'question')
  assert.equal(s({ done: 'plain', meeting: true }).card, 'done')
  assert.equal(s({ meeting: true, sent: true }).card, 'meeting')
  assert.equal(s({ sent: true, focusDone: true }).card, 'sent')
  assert.equal(s({ focusDone: true, battery: true }).card, 'focus')
  assert.equal(s({ battery: true, usage: true }).card, 'battery')
  assert.equal(s({ usage: true, summary: true }).card, 'usage')
  assert.equal(s({ summary: true }).card, 'summary')
  assert.equal(s({ summary: true }).dockNotice, null)
})

test('aviso da impressora: cartão no Notch, depois dos outros avisos; trecho no Dock', () => {
  assert.equal(s({ printer: true }).card, 'printer')
  assert.equal(s({ printer: true }).dockNotice, null)
  for (const [key, card] of [['battery', 'battery'], ['usage', 'usage'], ['summary', 'summary'], ['meeting', 'meeting'], ['sent', 'sent'], ['focusDone', 'focus']]) {
    assert.equal(s({ printer: true, [key]: true }).card, card, key)
  }
  assert.equal(s({ printer: true, done: 'plain' }).card, 'done')
  assert.equal(s({ printer: true, request: 'permission' }).card, 'permission')
  assert.equal(s({ printer: true, open: true }).card, 'panel')
  const dock = s({ layout: 'dock', printer: true })
  assert.equal(dock.card, null)
  assert.equal(dock.dockNotice, 'printer')
  assert.equal(s({ layout: 'dock', printer: true, summary: true }).dockNotice, 'summary')
  assert.equal(s({ layout: 'dock', printer: true, request: 'permission' }).dockNotice, 'printer')
  assert.equal(s({ ...dockNeko, printer: true }).dockVisible, true)
})

test('Modo Dock: "terminou" sem próximo vira trecho; com próximo vira cartão', () => {
  const plain = s({ layout: 'dock', done: 'plain' })
  assert.equal(plain.card, null)
  assert.equal(plain.dockNotice, 'done')
  const next = s({ layout: 'dock', done: 'next' })
  assert.equal(next.card, 'done')
  assert.equal(next.dockNotice, null)
})

test('Modo Dock: fila, bateria, uso e resumo viram trecho (podem conviver com um cartão)', () => {
  assert.equal(s({ layout: 'dock', sent: true }).dockNotice, 'sent')
  assert.equal(s({ layout: 'dock', sent: true }).card, null)
  const both = s({ layout: 'dock', battery: true, request: 'permission' })
  assert.equal(both.card, 'permission')
  assert.equal(both.dockNotice, 'battery')
  assert.equal(s({ layout: 'dock', usage: true, summary: true }).dockNotice, 'usage')
  assert.equal(s({ layout: 'dock', summary: true }).dockNotice, 'summary')
  assert.equal(s({ layout: 'dock', game: true, done: 'plain', battery: true }).dockNotice, 'battery')
})

test('Dock · Completo: dock sempre na tela', () => {
  assert.deepEqual(s({ layout: 'dock' }), { rest: 'dock', card: null, dockNotice: null, dockVisible: true })
})

test('Dock · Neko: só o Neko em repouso; o dock aparece com peek, cartão, aviso, jogo, foco e atenção', () => {
  assert.deepEqual(s(dockNeko), { rest: 'neko', card: null, dockNotice: null, dockVisible: false })
  for (const why of [{ dockPeek: true }, { open: true }, { request: 'permission' }, { battery: true }, { game: true }, { focusRunning: true }, { attention: true }, { menu: true }]) {
    const r = s({ ...dockNeko, ...why })
    assert.equal(r.dockVisible, true, JSON.stringify(why))
    assert.equal(r.rest, 'dock', JSON.stringify(why))
  }
})

test('Dock · Neko: Claude trabalhando não mostra o dock', () => {
  assert.equal(s({ ...dockNeko, claudeActive: true }).dockVisible, false)
})

test('Modo Notch nunca tem dock nem trecho de aviso', () => {
  const r = s({ battery: true, game: true, focusRunning: true, dockPeek: true, attention: true })
  assert.equal(r.dockVisible, false)
  assert.equal(r.dockNotice, null)
})

test('prévia das janelas (appPeek): só no Modo Dock e de menor prioridade entre os cartões', () => {
  assert.equal(s({ layout: 'dock', appPeek: true }).card, 'appPeek')
  // Modo Notch nunca tem prévia
  assert.equal(s({ appPeek: true }).card, null)
  assert.equal(s({ layout: 'notch', appPeek: true, battery: true }).card, 'battery')
  // menus, painel, pedido, terminou, reunião, fila mandada (não existe no dock) e foco passam na frente
  for (const over of [{ appMenu: true }, { menu: true }, { trayMenu: true }, { powerMenu: true }, { open: true }, { request: 'question' }, { request: 'permission' }, { done: 'next' }, { meeting: true }, { focusDone: true }]) {
    assert.notEqual(s({ layout: 'dock', appPeek: true, ...over }).card, 'appPeek', JSON.stringify(over))
  }
  assert.equal(s({ layout: 'dock', appPeek: true, appMenu: true }).card, 'appMenu')
  assert.equal(s({ layout: 'dock', appPeek: true, open: true }).card, 'panel')
  assert.equal(s({ layout: 'dock', appPeek: true, request: 'question' }).card, 'question')
  assert.equal(s({ layout: 'dock', appPeek: true, done: 'next' }).card, 'done')
  assert.equal(s({ layout: 'dock', appPeek: true, meeting: true }).card, 'meeting')
  assert.equal(s({ layout: 'dock', appPeek: true, focusDone: true }).card, 'focus')
  // "terminou" sem próximo, bateria, uso e resumo viram trecho ao lado do Neko: a prévia continua
  const withNotice = s({ layout: 'dock', appPeek: true, battery: true })
  assert.equal(withNotice.card, 'appPeek')
  assert.equal(withNotice.dockNotice, 'battery')
  assert.equal(s({ layout: 'dock', appPeek: true, done: 'plain' }).card, 'appPeek')
})

test('prévia no Modo Jogo: aparece, e o pedido do Claude (que não aparece no jogo) não a esconde', () => {
  assert.equal(s({ layout: 'dock', game: true, appPeek: true }).card, 'appPeek')
  assert.equal(s({ layout: 'dock', game: true, appPeek: true, request: 'permission' }).card, 'appPeek')
  assert.equal(s({ layout: 'dock', game: true, appPeek: true, meeting: true }).card, 'meeting')
})

test('Dock · Neko: a prévia mostra o dock', () => {
  const r = s({ ...dockNeko, appPeek: true })
  assert.equal(r.card, 'appPeek')
  assert.equal(r.dockVisible, true)
  assert.equal(r.rest, 'dock')
})

test('teclas de volume: vencem terminou, reunião, fila mandada e foco; perdem para pedido, menu e painel', () => {
  const busy = { keyOsd: true }
  assert.equal(s({ ...busy, done: 'plain' }).card, 'volume')
  assert.equal(s({ ...busy, done: 'next' }).card, 'volume')
  assert.equal(s({ ...busy, meeting: true }).card, 'volume')
  assert.equal(s({ ...busy, sent: true }).card, 'volume')
  assert.equal(s({ ...busy, focusDone: true }).card, 'volume')
  assert.equal(s({ ...busy, request: 'permission' }).card, 'permission')
  assert.equal(s({ ...busy, menu: true }).card, 'menu')
  assert.equal(s({ ...busy, powerMenu: true }).card, 'powerMenu')
  assert.equal(s({ ...busy, open: true }).card, 'panel')
  assert.equal(s({ ...busy, battery: true }).card, 'volume')
})

test('contagem de energia do celular: vence tudo (menus, painel, pedido do Claude, avisos e Modo Jogo), nos dois modos', () => {
  const busy = { remotePower: true }
  for (const other of [{ menu: true }, { appMenu: true }, { trayMenu: true }, { powerMenu: true }, { open: true }, { request: 'permission' }, { request: 'question' }, { keyOsd: true }, { done: 'plain' }, { done: 'next' }, { meeting: true }, { sent: true }, { focusDone: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }, { game: true }]) {
    assert.equal(s({ ...busy, ...other }).card, 'remotePower', JSON.stringify(other))
    assert.equal(s({ ...busy, ...other, layout: 'dock' }).card, 'remotePower', 'dock ' + JSON.stringify(other))
  }
  assert.equal(s(busy).rest, 'strip')
  // Modo Dock: o dock aparece junto (o cartão mostra o dock, como os outros)
  const dock = s({ ...dockNeko, ...busy })
  assert.equal(dock.card, 'remotePower')
  assert.equal(dock.dockVisible, true)
  assert.equal(dock.rest, 'dock')
  // sem a contagem, nada muda
  assert.equal(s({ remotePower: false }).card, null)
  assert.equal(s({ remotePower: false, open: true }).card, 'panel')
})

test('contagem de energia: não é um cartão que aparece sozinho (SELF_CARDS), o clique vale na hora', async () => {
  const { SELF_CARDS } = await import('../../src/lib/surface.ts')
  assert.equal(SELF_CARDS.includes('remotePower'), false)
})

test('Tela vista (celular vendo a tela): tira o Neko do repouso, mantém o dock à mostra e o cartão é o de menor prioridade', () => {
  // o chip tem que aparecer: Neko pendurado vira faixa; Dock · Neko mostra o dock
  assert.equal(s({ ...notchNeko, screenView: true }).rest, 'strip')
  assert.equal(s({ ...notchNeko }).rest, 'neko')
  assert.equal(s({ ...dockNeko, screenView: true }).dockVisible, true)
  assert.equal(s({ ...dockNeko, screenView: true }).rest, 'dock')
  assert.equal(s({ ...dockNeko }).dockVisible, false)
  // sem cartão aberto, só o chip (nenhum cartão sozinho)
  assert.equal(s({ screenView: true }).card, null)
  assert.equal(s({ layout: 'dock', screenView: true }).card, null)
  // cartão aberto
  assert.equal(s({ screenView: true, screenCard: true }).card, 'screenView')
  assert.equal(s({ layout: 'dock', screenView: true, screenCard: true }).card, 'screenView')
  assert.equal(s({ layout: 'dock', screenView: true, screenCard: true }).dockNotice, null)
  // menor prioridade: perde para tudo que já existe nos dois modos
  for (const [key, card] of [['printer', 'printer'], ['summary', 'summary'], ['usage', 'usage'], ['battery', 'battery'], ['focusDone', 'focus'], ['meeting', 'meeting'], ['keyOsd', 'volume'], ['menu', 'menu'], ['open', 'panel']]) {
    assert.equal(s({ screenView: true, screenCard: true, [key]: true }).card, card, key)
  }
  assert.equal(s({ screenView: true, screenCard: true, request: 'permission' }).card, 'permission')
  assert.equal(s({ layout: 'dock', screenView: true, screenCard: true, appPeek: true }).card, 'appPeek')
  assert.equal(s({ layout: 'dock', screenView: true, screenCard: true, meeting: true }).card, 'meeting')
  // aparece sozinho: os botões só respondem depois de armar
  assert.ok(SELF_CARDS.includes('screenView'))
  assert.ok(NO_AUTO_OPEN.includes('screenView'))
})

test('texto do celular copiado (cartão de 3 s): vence terminou, reunião, fila, foco, avisos e o cartão da tela vista; perde para volume, pedido, menu e painel', () => {
  const busy = { phoneClip: true }
  for (const layout of ['notch', 'dock']) {
    const at = { layout }
    assert.equal(s({ ...at, ...busy }).card, 'phoneClip', layout)
    for (const other of [{ done: 'plain' }, { done: 'next' }, { meeting: true }, { sent: true }, { focusDone: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }, { screenView: true, screenCard: true }]) {
      assert.equal(s({ ...at, ...busy, ...other }).card, 'phoneClip', layout + ' ' + JSON.stringify(other))
    }
    for (const [other, card] of [[{ keyOsd: true }, 'volume'], [{ request: 'permission' }, 'permission'], [{ request: 'question' }, 'question'], [{ menu: true }, 'menu'], [{ powerMenu: true }, 'powerMenu'], [{ open: true }, 'panel'], [{ remotePower: true }, 'remotePower']]) {
      assert.equal(s({ ...at, ...busy, ...other }).card, card, layout + ' ' + JSON.stringify(other))
    }
  }
  // sem o cartão, nada muda
  assert.equal(s({ phoneClip: false }).card, null)
  // é um aviso sem botões: não está em SELF_CARDS, e passar o mouse não abre o painel por cima dele
  assert.equal(SELF_CARDS.includes('phoneClip'), false)
  assert.ok(NO_AUTO_OPEN.includes('phoneClip'))
  // no Modo Dock o dock aparece junto, como nos outros cartões
  assert.equal(s({ ...dockNeko, ...busy }).dockVisible, true)
})

test('em chamada: os avisos de baixa prioridade somem, o resto continua (nos dois modos)', () => {
  for (const base of [{}, dockNeko, { layout: 'dock', variant: { notch: 'strip', dock: 'full' } }]) {
    for (const quiet of [{ done: 'plain' }, { done: 'next' }, { sent: true }, { battery: true }, { usage: true }, { summary: true }, { printer: true }]) {
      const out = s({ ...base, ...quiet, quiet: true })
      assert.equal(out.card, null, JSON.stringify(quiet))
      assert.equal(out.dockNotice, null, JSON.stringify(quiet))
      // fora de chamada o mesmo aviso aparece (o cartão ou o trecho do dock)
      const normal = s({ ...base, ...quiet })
      assert.ok(normal.card || normal.dockNotice, JSON.stringify(quiet))
    }
    assert.equal(s({ ...base, request: 'permission', quiet: true }).card, 'permission')
    assert.equal(s({ ...base, request: 'question', quiet: true }).card, 'question')
    assert.equal(s({ ...base, meeting: true, quiet: true }).card, 'meeting')
    assert.equal(s({ ...base, focusDone: true, quiet: true }).card, 'focus')
    assert.equal(s({ ...base, remotePower: true, quiet: true }).card, 'remotePower')
  }
  // com um aviso de baixa prioridade e outro que continua, o que continua aparece
  assert.equal(s({ done: 'plain', meeting: true, quiet: true }).card, 'meeting')
})

test('VPN ligada no Modo Jogo (vpnGame): cartão no Modo Notch, trecho ao lado do Neko no Modo Dock; vence o Modo Jogo, o Modo fino e a chamada; cede a pedido, menu, painel e foco', () => {
  const busy = { vpnGame: true, game: true }
  // Modo Notch: é o cartão (só os cartões acima dele ganham)
  assert.equal(s(busy).card, 'vpnGame')
  assert.equal(s({ ...busy, thin: true }).card, 'vpnGame')
  assert.equal(s({ ...busy, quiet: true }).card, 'vpnGame')
  assert.equal(s({ ...busy, focusDone: true }).card, 'focus')
  assert.equal(s({ ...busy, meeting: true }).card, 'meeting')
  assert.equal(s({ ...busy, shortcutCard: true }).card, 'vpnGame')
  assert.equal(s({ ...busy, battery: true, usage: true, summary: true, printer: true }).card, 'vpnGame')
  for (const [other, card] of [[{ keyOsd: true }, 'volume'], [{ menu: true }, 'menu'], [{ open: true }, 'panel'], [{ remotePower: true }, 'remotePower'], [{ phoneClip: true }, 'phoneClip']]) {
    assert.equal(s({ ...busy, ...other }).card, card, JSON.stringify(other))
  }
  assert.equal(s({ vpnGame: false, game: true }).card, null)
  // Modo Dock: não vira cartão; é o trecho ao lado do Neko, o primeiro da lista, e o dock aparece
  const dock = s({ ...busy, layout: 'dock', variant: { notch: 'strip', dock: 'neko' } })
  assert.equal(dock.card, null)
  assert.equal(dock.dockNotice, 'vpnGame')
  assert.equal(dock.dockVisible, true)
  assert.equal(s({ layout: 'dock', variant: { notch: 'strip', dock: 'neko' }, vpnGame: true, battery: true, summary: true }).dockNotice, 'vpnGame')
  assert.equal(s({ layout: 'dock', variant: { notch: 'strip', dock: 'neko' }, thin: true, vpnGame: true }).dockNotice, 'vpnGame')
  // sem botões: não está em SELF_CARDS, e passar o mouse não é bloqueado
  assert.equal(SELF_CARDS.includes('vpnGame'), false)
  assert.equal(NO_AUTO_OPEN.includes('vpnGame'), false)
})
