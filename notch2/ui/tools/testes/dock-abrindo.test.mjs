// Retorno ao abrir um app no dock: as funções puras startLaunch / settleLaunch / launchWait (lib/dock.ts), a ligação no gancho e no slot, e o CSS (2 pulinhos, nada em loop, sem animação com movimento reduzido)
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { startLaunch, settleLaunch, launchWait, LAUNCH_TIMEOUT_MS } = await import('../../src/lib/dock.ts')

const app = (key, windows = 0) => ({
  key,
  name: key,
  icon: null,
  pinned: true,
  pinId: null,
  launchable: true,
  windows: Array.from({ length: windows }, (_, i) => ({ id: `${key}-${i}`, title: 't', minimized: false, flashing: false })),
})
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')

test('o prazo é de 12 s', () => {
  assert.equal(LAUNCH_TIMEOUT_MS, 12000)
})

test('startLaunch: só arma com o app sem janelas', () => {
  assert.deepEqual(startLaunch({}, app('a'), 1000), { a: 1000 })
  const withWindow = {}
  assert.equal(startLaunch(withWindow, app('a', 1), 1000), withWindow, 'com janela o clique foca ou minimiza: nada arma')
  const empty = {}
  assert.equal(startLaunch(empty, undefined, 1000), empty, 'app que a lista não tem: nada arma')
})

test('startLaunch: já armado mantém o instante (o prazo não se estende) e devolve o mesmo objeto', () => {
  const state = { a: 1000 }
  assert.equal(startLaunch(state, app('a'), 5000), state)
  assert.deepEqual(startLaunch(state, app('b'), 5000), { a: 1000, b: 5000 }, 'outro app entra sem mexer no primeiro')
})

test('startLaunch não altera o estado de entrada', () => {
  const state = Object.freeze({ a: 1 })
  assert.doesNotThrow(() => startLaunch(state, app('b'), 2))
  assert.deepEqual(state, { a: 1 })
})

test('settleLaunch: a janela aparecer desarma; os outros continuam', () => {
  const state = { a: 1000, b: 1000 }
  assert.deepEqual(settleLaunch(state, [app('a', 1), app('b')], 2000), { b: 1000 })
})

test('settleLaunch: o app sair da lista desarma', () => {
  assert.deepEqual(settleLaunch({ a: 1000 }, [app('b')], 2000), {})
})

test('settleLaunch: passado o prazo desarma; um instante antes, não', () => {
  const state = { a: 1000 }
  assert.equal(settleLaunch(state, [app('a')], 1000 + LAUNCH_TIMEOUT_MS - 1), state, 'ainda dentro do prazo: o mesmo objeto')
  assert.deepEqual(settleLaunch(state, [app('a')], 1000 + LAUNCH_TIMEOUT_MS), {})
})

test('settleLaunch: nada a tirar devolve o mesmo objeto (sem renderizar à toa)', () => {
  const state = { a: 1000 }
  assert.equal(settleLaunch(state, [app('a')], 2000), state)
  const empty = {}
  assert.equal(settleLaunch(empty, [app('a')], 2000), empty)
})

test('launchWait: sem ninguém abrindo é null; senão, o que falta para o prazo do mais antigo', () => {
  assert.equal(launchWait({}, 5000), null)
  assert.equal(launchWait({ a: 1000, b: 4000 }, 3000), 1000 + LAUNCH_TIMEOUT_MS - 3000)
  assert.equal(launchWait({ a: 1000 }, 1000 + LAUNCH_TIMEOUT_MS + 50), 0, 'já passou: 0, nunca negativo')
})

test('o gancho arma no clique e no abrir outra instância, e entrega `launching`', () => {
  const hook = read('../../src/hooks/use-dock.ts')
  assert.match(hook, /click: \(key: string\) => \{\s*setLaunching\(\(state\) => startLaunch\(/)
  assert.match(hook, /launch: \(key: string\) => \{\s*setLaunching\(\(state\) => startLaunch\(/)
  assert.match(hook, /return \{ apps, foreground, status, badges, launching, actions \}/)
})

test('o slot pula só com `launching` e mostra o ponto apagado quando o app ainda não tem janela', () => {
  const bar = read('../../src/components/dock-bar.tsx')
  assert.match(bar, /launching=\{app\.key in launching\}/)
  assert.match(bar, /\$\{launching \? 'dock-launching' : ''\}/)
  assert.match(bar, /launching && state === 'none' && <span data-launching-dot/)
})

test('CSS: 2 pulinhos de ~700 ms, nada em loop, sem animação com movimento reduzido', () => {
  const css = read('../../src/index.css')
  const rule = css.match(/\.dock-launching \{([^}]*)\}/)?.[1] ?? ''
  assert.match(rule, /animation: dock-launch-hop 700ms ease-out 2;/, 'duas repetições, nunca infinite')
  assert.doesNotMatch(rule, /infinite/)
  assert.match(css, /@keyframes dock-launch-hop/)
  const reduced = css.match(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\n\}/)?.[1] ?? ''
  assert.match(reduced, /\.dock-launching/)
  assert.match(reduced, /animation: none !important/)
})
