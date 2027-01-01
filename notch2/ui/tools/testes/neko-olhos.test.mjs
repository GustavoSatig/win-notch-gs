// Olhos do Neko seguindo o mouse (lib/neko-gaze.ts): as 8 direções e o centro, óculos e pixel art, uma escrita por direção, o limite de
// 50 ms, o único temporizador (a volta ao centro, que se encerra), o mouse de outra janela e onde o Neko segue o mouse.
// Rodar (em notch2/ui): node --test tools/testes/neko-olhos.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const G = await import('../../src/lib/neko-gaze.ts')

const DIRS = { e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0], nw: [-1, -1], n: [0, -1], ne: [1, -1] }
const at = (max, d = 40) => Object.fromEntries(Object.entries(DIRS).map(([k, [x, y]]) => [k, G.gazeOffset(x * d, y * d, max)]))

test('8 direções: até 3 x 2 unidades, diagonal na elipse, centro a menos de 14 px do bicho', () => {
  assert.deepEqual(at(G.gazeMax(false, false)), {
    e: [3, 0], se: [2.12, 1.41], s: [0, 2], sw: [-2.12, 1.41], w: [-3, 0], nw: [-2.12, -1.41], n: [0, -2], ne: [2.12, -1.41],
  })
  const max = G.gazeMax(false, false)
  assert.deepEqual(G.gazeOffset(0, 0, max), [0, 0])
  assert.deepEqual(G.gazeOffset(13.9, 0, max), [0, 0])
  assert.deepEqual(G.gazeOffset(14, 0, max), [3, 0])
  // o setor de cada direção tem 45°: 20° ainda é leste, 25° já é sudeste
  const deg = (a) => G.gazeOffset(100 * Math.cos((a * Math.PI) / 180), 100 * Math.sin((a * Math.PI) / 180), max)
  assert.deepEqual(deg(20), [3, 0])
  assert.deepEqual(deg(25), [2.12, 1.41])
  assert.deepEqual(deg(-170), [-3, 0])
})

test('com óculos anda menos (2,2 x 1,5)', () => {
  assert.deepEqual(at(G.gazeMax(true, false)), {
    e: [2.2, 0], se: [1.56, 1.06], s: [0, 1.5], sw: [-1.56, 1.06], w: [-2.2, 0], nw: [-1.56, -1.06], n: [0, -1.5], ne: [1.56, -1.06],
  })
})

test('pixel art: passos de 2, sem passar do máximo (com óculos só para os lados)', () => {
  assert.deepEqual(at(G.gazeMax(false, true)), {
    e: [2, 0], se: [2, 2], s: [0, 2], sw: [-2, 2], w: [-2, 0], nw: [-2, -2], n: [0, -2], ne: [2, -2],
  })
  const glasses = at(G.gazeMax(true, true))
  assert.deepEqual(glasses.e, [2, 0])
  assert.deepEqual(glasses.s, [0, 0])
  assert.deepEqual(glasses.nw, [-2, 0])
})

// ---------- createGaze: svg e relógio falsos ----------

const group = () => {
  const attrs = new Map()
  const g = {
    writes: 0,
    getAttribute: (k) => attrs.get(k) ?? null,
    setAttribute: (k, v) => { g.writes++; attrs.set(k, v) },
    removeAttribute: (k) => { g.writes++; attrs.delete(k) },
    get transform() { return attrs.get('transform') ?? null },
  }
  return g
}

// Neko de 24 px com o meio em (112, 112)
function setup(max = G.gazeMax(false, false)) {
  const doc = {}
  const eyes = { current: group() }
  const svg = {
    ownerDocument: doc,
    querySelector: (s) => (assert.equal(s, '.neko-gaze'), eyes.current),
    getBoundingClientRect: () => ({ left: 100, top: 100, width: 24, height: 24 }),
  }
  const clock = {
    time: 0, timers: new Map(), next: 1, armed: 0,
    now: () => clock.time,
    set: (fn, ms) => { clock.armed++; clock.timers.set(clock.next, { fn, due: clock.time + ms }); return clock.next++ },
    clear: (id) => { clock.timers.delete(id) },
    go: (ms) => {
      const end = clock.time + ms
      for (;;) {
        const due = [...clock.timers.entries()].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due)[0]
        if (!due) break
        clock.timers.delete(due[0])
        clock.time = due[1].due
        due[1].fn()
      }
      clock.time = end
    },
  }
  const gaze = G.createGaze(svg, max, clock)
  const move = (dx, dy, target = { ownerDocument: doc }) => gaze.move({ clientX: 112 + dx, clientY: 112 + dy, timeStamp: clock.time, target })
  return { eyes, clock, gaze, move }
}

test('1.000 movimentos na mesma direção = 1 escrita e 1 temporizador; sem movimento por 1,5 s volta ao centro e não sobra nada', () => {
  const { eyes, clock, move } = setup()
  for (let i = 0; i < 1000; i++) { move(40 + (i % 5), 0); clock.go(1) }
  assert.equal(eyes.current.writes, 1)
  assert.equal(eyes.current.transform, 'translate(3 0)')
  assert.equal(clock.timers.size, 1)
  clock.go(1_498) // 1.499 ms depois do último movimento
  assert.equal(eyes.current.transform, 'translate(3 0)')
  clock.go(2)
  assert.equal(eyes.current.transform, null)
  assert.equal(eyes.current.writes, 2)
  assert.equal(clock.timers.size, 0)
  assert.ok(clock.armed <= 2, 'não rearma a cada movimento')
})

test('no máximo uma escrita a cada 50 ms, e só quando a direção muda', () => {
  const { eyes, clock, move } = setup()
  move(40, 0)
  clock.go(20)
  move(0, 40)
  assert.equal(eyes.current.transform, 'translate(3 0)', 'antes dos 50 ms não escreve')
  clock.go(30)
  move(0, 40)
  assert.equal(eyes.current.transform, 'translate(0 2)')
  assert.equal(eyes.current.writes, 2)
})

test('em cima do bicho os olhos ficam no meio, sem armar temporizador', () => {
  const { eyes, clock, move } = setup()
  move(2, 2)
  assert.equal(eyes.current.writes, 0)
  assert.equal(clock.timers.size, 0)
  clock.go(100)
  move(40, 0)
  clock.go(100)
  move(0, 0)
  assert.equal(eyes.current.transform, null)
})

test('mouse em outra janela (a do dock, em "Os dois") não conta', () => {
  const { eyes, clock, move } = setup()
  move(40, 0, { ownerDocument: {} })
  move(40, 0, null)
  assert.equal(eyes.current.writes, 0)
  assert.equal(clock.timers.size, 0)
})

test('troca de humor remonta o grupo: o novo recebe a direção mesmo sem mudar; olho fechado (sem grupo) não arma nada', () => {
  const { eyes, clock, move } = setup()
  move(40, 0)
  eyes.current = group()
  clock.go(100)
  move(40, 0)
  assert.equal(eyes.current.transform, 'translate(3 0)')

  const closed = setup()
  closed.eyes.current = null
  closed.move(40, 0)
  assert.equal(closed.clock.timers.size, 0)
})

test('desligar (stop) volta ao centro e desarma', () => {
  const { eyes, clock, gaze, move } = setup()
  move(40, 0)
  gaze.stop()
  assert.equal(eyes.current.transform, null)
  assert.equal(clock.timers.size, 0)
})

// ---------- Onde segue o mouse ----------

const src = (file) => fs.readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8')

test('olhos abertos: De boa, Focado e Curioso', () => {
  assert.deepEqual([...G.GAZE_MOODS], ['idle', 'working', 'waiting'])
})

test('só a faixa e o dock são lively (nunca nas prévias): nenhum outro Neko segue o mouse', () => {
  const dir = new URL('../../src/', import.meta.url)
  const using = fs.readdirSync(dir, { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => f.endsWith('.tsx') && /<(Neko|Mascot)\b[^>]*\slively\b/.test(src(f)))
    .sort()
  assert.deepEqual(using, ['components/closed-pill.tsx', 'components/dock-bar.tsx', 'components/neko.tsx'])
  for (const f of ['components/closed-pill.tsx', 'components/dock-bar.tsx']) assert.match(src(f), /lively=\{!preview\}/, f)
})
