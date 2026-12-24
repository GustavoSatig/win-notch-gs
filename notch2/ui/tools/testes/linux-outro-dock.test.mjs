// Linux › Aviso de outro dock (lib/linux-desktop.ts, a tela Modo e os nomes que o host manda)
// Rodar (em notch2/ui): node --test tools/testes/linux-outro-dock.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const { linuxDesktopNotes, normalizeLinuxDesktop, NO_LINUX_DESKTOP } = await import('../../src/lib/linux-desktop.ts')
const { MIRROR_KIND } = await import('../../src/lib/remote.ts')
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const PLANK = 'O Plank também está aberto. Feche-o e tire-o dos aplicativos de início para não ficarem dois docks.'
const NO_RESERVE = 'Este gerenciador de janelas não deixa reservar espaço.'
const desktop = (over = {}) => ({ ...NO_LINUX_DESKTOP, name: 'Xfwm4', ...over })

test('outro dock: avisa em Dock e em "Os dois"; no Modo Notch e sem outro dock, nada', () => {
  for (const layout of ['dock', 'both']) {
    assert.deepEqual(linuxDesktopNotes(desktop({ otherDock: 'plank' }), layout), [PLANK], layout)
    assert.deepEqual(linuxDesktopNotes(desktop(), layout), [], layout)
  }
  assert.deepEqual(linuxDesktopNotes(desktop({ otherDock: 'plank', limits: ['reserve'] }), 'notch'), [])
})

test('limite de reserva: uma linha, depois do outro dock; o limite do dock não tem texto (os quadros já ficam travados)', () => {
  assert.deepEqual(linuxDesktopNotes(desktop({ limits: ['reserve'] }), 'dock'), [NO_RESERVE])
  assert.deepEqual(linuxDesktopNotes(desktop({ otherDock: 'plank', limits: ['dock', 'reserve'] }), 'both'), [PLANK, NO_RESERVE])
  assert.deepEqual(linuxDesktopNotes(desktop({ limits: ['dock'] }), 'dock'), [])
})

test('mensagem do host: passa o que é conhecido e ignora o resto', () => {
  assert.deepEqual(normalizeLinuxDesktop({ name: 'KWin', otherDock: 'latte-dock', limits: ['reserve', 'dock'] }), { name: 'KWin', otherDock: 'latte-dock', limits: ['dock', 'reserve'] })
  for (const otherDock of ['outro', 'toString', '', 3, null, undefined, {}]) assert.equal(normalizeLinuxDesktop({ otherDock }).otherDock, null, String(otherDock))
  for (const limits of [null, 'reserve', {}, ['x']]) assert.deepEqual(normalizeLinuxDesktop({ limits }).limits, [])
  assert.deepEqual(normalizeLinuxDesktop({}), NO_LINUX_DESKTOP)
})

test('todo dock que o host reconhece (linux/panels.js) tem nome na tela', () => {
  const list = /const DOCKS = new Map\((\[\[.*\]\])\)/.exec(read('../linux/panels.js'))[1]
  const names = [...new Set(JSON.parse(list.replaceAll("'", '"')).map(([, name]) => name))]
  assert.ok(names.includes('plank'))
  for (const name of names) {
    assert.equal(normalizeLinuxDesktop({ otherDock: name }).otherDock, name)
    assert.match(linuxDesktopNotes(desktop({ otherDock: name }), 'dock')[0], /^O [A-Z][\w -]+ também está aberto\. /, name)
  }
})

test('só no Linux e só no PC: a tela confere a plataforma, sem botão, e a mensagem não vai ao celular', () => {
  const page = read('src/components/settings-mode.tsx')
  assert.match(page, /usePlatform\(\) === 'linux' \? linuxDesktopNotes\(/)
  assert.match(page, /<p key=\{note\} data-desktop-note [^>]*>\s*\{note\}\s*<\/p>/)
  assert.equal(MIRROR_KIND.linuxDesktop, 'skip')
})
