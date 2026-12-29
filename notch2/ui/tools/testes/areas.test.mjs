// Notch › Áreas de trabalho virtuais: o estado que o host manda (qualquer lixo vira "sem controle"), os passos nas pontas e com a troca pausada, os textos,
// a capacidade (chave ausente = não tem) e as listas de mensagens do celular. Sem React: o desenho está na cena areas.mjs
// Rodar (em notch2/ui): node --test tools/testes/areas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'

globalThis.window = globalThis.window ?? {} // o remote.ts não precisa, mas outros módulos importados olham para window ao carregar
const require = createRequire(import.meta.url)
const vd = await import('../../src/lib/virtual-desktops.ts')
const remote = await import('../../src/lib/remote.ts')
const caps = await import('../../src/lib/capabilities.ts')
const { MIRROR_TYPES } = require('../../../phone/mirror.js')
const { RULES, WATCH_TYPES } = require('../../../phone/relay.js')

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const msg = (index, count, name = null, blocked = null) => ({ type: 'virtualDesktops', index, count, name, blocked })

// ---------- o estado ----------

test('normalizeDesktops: mensagem certa vira o estado, sem mexer nos valores', () => {
  assert.deepEqual(vd.normalizeDesktops(msg(2, 3, 'Trabalho', 'game')), { index: 2, count: 3, name: 'Trabalho', blocked: 'game' })
  assert.deepEqual(vd.normalizeDesktops(msg(1, 2)), { index: 1, count: 2, name: null, blocked: null })
  assert.deepEqual(vd.normalizeDesktops(msg(12, 12)), { index: 12, count: 12, name: null, blocked: null })
})

test('normalizeDesktops: qualquer coisa incoerente vira "sem controle" (0, 0, null, null)', () => {
  const none = { index: 0, count: 0, name: null, blocked: null }
  assert.deepEqual(vd.NO_DESKTOPS, none)
  const bad = [
    null, undefined, 'texto', 7, [], {},
    msg(0, 0), msg(1, 1), msg(1, 0), msg(0, 3), msg(4, 3), msg(-1, 3), msg(2, -3),
    msg(1.5, 3), msg(2, 3.5), msg('2', 3), msg(2, '3'), msg(NaN, 3), msg(2, Infinity), msg(null, null), msg(undefined, undefined),
  ]
  for (const message of bad) assert.deepEqual(vd.normalizeDesktops(message), none, JSON.stringify(message))
  assert.equal(vd.hasDesktops(vd.normalizeDesktops(msg(1, 1))), false, 'uma área só: nada aparece')
})

test('normalizeDesktops: nome que não é texto ou é vazio vira null; nome comprido é cortado em 40; bloqueio desconhecido vira null', () => {
  for (const name of [5, true, {}, [], '', '   ']) assert.equal(vd.normalizeDesktops(msg(1, 2, name)).name, null, JSON.stringify(name))
  assert.equal(vd.normalizeDesktops(msg(1, 2, '  Casa  ')).name, 'Casa')
  assert.equal(vd.normalizeDesktops(msg(1, 2, 'x'.repeat(100))).name.length, vd.DESKTOP_NAME_MAX)
  assert.equal(vd.DESKTOP_NAME_MAX, 40)
  for (const blocked of ['', 'outro', 5, {}, 'toString', '__proto__']) assert.equal(vd.normalizeDesktops(msg(1, 2, null, blocked)).blocked, null, String(blocked))
  for (const blocked of ['anticheat', 'game', 'fullscreen']) assert.equal(vd.normalizeDesktops(msg(1, 2, null, blocked)).blocked, blocked)
})

// ---------- passos ----------

test('canStep: não dá a volta; a seta da ponta fica de fora', () => {
  const first = vd.normalizeDesktops(msg(1, 3))
  const middle = vd.normalizeDesktops(msg(2, 3))
  const last = vd.normalizeDesktops(msg(3, 3))
  assert.deepEqual([vd.canStep(first, 'prev'), vd.canStep(first, 'next')], [false, true])
  assert.deepEqual([vd.canStep(middle, 'prev'), vd.canStep(middle, 'next')], [true, true])
  assert.deepEqual([vd.canStep(last, 'prev'), vd.canStep(last, 'next')], [true, false])
})

test('canStep: com a troca pausada ou sem controle nenhum passo vale', () => {
  for (const blocked of ['anticheat', 'game', 'fullscreen']) {
    const state = vd.normalizeDesktops(msg(2, 3, null, blocked))
    assert.deepEqual([vd.canStep(state, 'prev'), vd.canStep(state, 'next')], [false, false], blocked)
  }
  assert.deepEqual([vd.canStep(vd.NO_DESKTOPS, 'prev'), vd.canStep(vd.NO_DESKTOPS, 'next')], [false, false])
})

// ---------- textos ----------

test('desktopTitle: com e sem nome, e com a troca pausada pelo motivo', () => {
  assert.equal(vd.desktopTitle(vd.normalizeDesktops(msg(2, 3, 'Trabalho'))), 'Área de trabalho 2 de 3: Trabalho')
  assert.equal(vd.desktopTitle(vd.normalizeDesktops(msg(2, 3))), 'Área de trabalho 2 de 3')
  assert.equal(vd.desktopTitle(vd.normalizeDesktops(msg(1, 2, 'Casa', 'anticheat'))), 'Área de trabalho 1 de 2: Casa · troca pausada com o anti-cheat aberto')
  assert.equal(vd.desktopTitle(vd.normalizeDesktops(msg(1, 2, null, 'game'))), 'Área de trabalho 1 de 2 · troca pausada no Modo Jogo')
  assert.equal(vd.desktopTitle(vd.normalizeDesktops(msg(1, 2, null, 'fullscreen'))), 'Área de trabalho 1 de 2 · troca pausada em tela cheia')
})

test('rótulos dos botões', () => {
  assert.equal(vd.desktopStepLabel('prev'), 'Área de trabalho anterior')
  assert.equal(vd.desktopStepLabel('next'), 'Próxima área de trabalho')
})

// ---------- capacidade e listas do celular ----------

test('capacidade virtualDesktops: chave ausente = não tem; só true liga', () => {
  const base = { platform: 'windows', shell: 'wpf-webview2', hostVersion: '1', caps: {} }
  assert.equal(caps.can(base, 'virtualDesktops'), false, 'host antigo e Linux')
  assert.equal(caps.can(caps.DEFAULT_CAPABILITIES, 'virtualDesktops'), false, 'antes de o host falar')
  assert.equal(caps.can({ ...base, caps: { virtualDesktops: false } }, 'virtualDesktops'), false)
  assert.equal(caps.can({ ...base, caps: { virtualDesktops: true } }, 'virtualDesktops'), true)
})

test('listas de mensagens: virtualDesktops é skip, virtualDesktopStep é drop e a capacidade é off no celular', () => {
  assert.equal(remote.MIRROR_KIND.virtualDesktops, 'skip')
  assert.equal(remote.RELAY_KIND.virtualDesktopStep, 'drop')
  assert.equal(remote.REMOTE_CAPS.virtualDesktops, 'off')
  const phone = remote.remoteCapabilities({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '1', caps: { virtualDesktops: true } })
  assert.equal(caps.can(phone, 'virtualDesktops'), false, 'no celular a capacidade vale false')
})

test('as mensagens das áreas não estão nas listas do que passa para o celular (mirror.js, relay.js, phone-mirror.ps1)', () => {
  const hostSource = read('../../../host/phone-mirror.ps1')
  const relaySource = read('../../../phone/relay.js')
  const mirrorSource = read('../../../phone/mirror.js')
  for (const type of ['virtualDesktops', 'virtualDesktopStep']) {
    assert.ok(!MIRROR_TYPES.includes(type), `${type} em MIRROR_TYPES`)
    assert.ok(!(type in RULES), `${type} em RULES`)
    assert.ok(!WATCH_TYPES.includes(type), `${type} em WATCH_TYPES`)
    assert.ok(!hostSource.includes(`'${type}'`), `${type} no phone-mirror.ps1`)
    assert.ok(!relaySource.includes(`'${type}'`) && !mirrorSource.includes(`'${type}'`), `${type} em relay.js ou mirror.js`)
  }
})

// ---------- o host e o Linux ----------

test('o host trata o passo, manda o estado no ready e declara a capacidade; o Linux declara false', () => {
  const main = read('../../../host/notch2.ps1')
  assert.match(main, /'virtualDesktopStep'\s*\{\s*Invoke-VirtualDesktopStep/)
  assert.match(main, /'ready'\s*\{\s*Sync-VirtualDesktops;\s*Send-VirtualDesktops -Force\s*\}/)
  assert.match(main, /Sync-VirtualDesktops\s+# \.\.\./, 'o Update-ScreenState também sincroniza')
  assert.match(read('../../../host/capabilities.ps1'), /virtualDesktops\s*=\s*\{[^}]*Test-VirtualDesktopsAvailable/)
  assert.match(read('../../../linux/capabilities.js'), /virtualDesktops:\s*false/)
  assert.match(read('../../../CONTRATOS.md'), /\| `virtualDesktopStep` \| U->H \|/)
})

test('a interface nunca guarda o nome da área nem o põe em log, localStorage ou sessionStorage, e não usa window.addEventListener', () => {
  for (const file of ['../../src/components/desktop-switcher.tsx', '../../src/hooks/use-virtual-desktops.ts', '../../src/lib/virtual-desktops.ts']) {
    const source = read(file)
    for (const re of [/window\.addEventListener/, /localStorage/, /sessionStorage/, /console\./]) assert.ok(!re.test(source), `${file}: ${re}`)
  }
})
