// Gestos do Neko (N4, hooks/use-neko-gesture.ts e styles/neko-gestures.css): qual gesto sai em cada troca de humor, a espera do
// "de vez em quando", as amplitudes que cabem na caixa 2..62 e em 2 px em todo bicho embutido com qualquer combinação de enfeites,
// e o CSS (uma iteração só, até 1 s, só transform e opacity, durações e picos iguais aos do TS).
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

globalThis.window ??= {} // lib/bridge.ts procura o host em window ao carregar (sem host = transporte vazio)
const G = await import('../../src/hooks/use-neko-gesture.ts')
const { NEKO_ACCESSORIES } = await import('../../src/lib/neko-accessories.ts')
const { SKIN_LIMITS } = await import('../../src/lib/neko-skin.ts')
const { MOOD_ORDER } = await import('../../src/lib/moods.ts')

const SKIN_DIR = new URL('../../src/lib/neko-skins/', import.meta.url)
const skins = []
for (const file of fs.readdirSync(SKIN_DIR).filter((f) => f.endsWith('.ts')).sort()) {
  const mod = await import(new URL(file, SKIN_DIR).href)
  for (const value of Object.values(mod)) if (value && typeof value === 'object' && value.format === 1 && 'body' in value) skins.push(value)
}

const { min, max } = SKIN_LIMITS
const EPS = 1e-6
const inside = (x, y) => x >= min - EPS && x <= max + EPS && y >= min - EPS && y <= max + EPS
const reachUnits = (size) => (G.MAX_SHIFT_PX * 64) / size

// Combinações de enfeites: nenhum, cada um sozinho e todas as de 3 encaixes (com "nenhum" em cada um)
const bySlot = (slot) => [null, ...NEKO_ACCESSORIES.filter((a) => a.slot === slot)]
const combos = []
for (const head of bySlot('head')) for (const face of bySlot('face')) for (const neck of bySlot('neck')) combos.push([head, face, neck].filter(Boolean))

const rotate = ([x, y], deg, [px, py]) => { // giro das orelhas
  const r = (deg * Math.PI) / 180
  return [px + (x - px) * Math.cos(r) - (y - py) * Math.sin(r), py + (x - px) * Math.sin(r) + (y - py) * Math.cos(r)]
}
const corners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]

test('troca de humor: Feliz pula, Curioso inclina, Bravo treme, Focado desce os óculos (só com óculos); o resto nada', () => {
  const g = (from, to, glasses = false) => G.eventGesture(from, to, glasses)
  assert.equal(g('idle', 'done'), 'hop')
  assert.equal(g('working', 'waiting'), 'tilt')
  assert.equal(g('idle', 'limit'), 'shake')
  assert.equal(g('idle', 'working', true), 'glasses')
  assert.equal(g('idle', 'working', false), null)
  for (const to of ['idle', 'sleepy', 'tired']) assert.equal(g('done', to, true), null, to)
  for (const m of MOOD_ORDER) assert.equal(g(m, m, true), null, 'sem troca: ' + m)
})

test('de vez em quando: 30 a 60 s; orelhas só em bicho com orelha espelhada', () => {
  assert.equal(G.idleDelay(() => 0), 30_000)
  assert.ok(G.idleDelay(() => 0.9999) < 60_000)
  assert.ok(G.idleDelay(() => 0.9999) >= 59_000)
  assert.deepEqual(G.idleGestures(null), ['look'])
  assert.deepEqual(G.idleGestures([18, 27]), ['look', 'ears'])
})

test('pivô das orelhas: Neko, raposa e panda giram as orelhas; robô (antena sem espelho) e pixel art não', () => {
  const pivot = Object.fromEntries(skins.map((s) => [s.id, G.earPivot(s)]))
  for (const id of ['neko', 'raposa', 'panda']) if (id in pivot) assert.ok(pivot[id], id)
  for (const id of ['robo', 'neko-retro']) if (id in pivot) assert.equal(pivot[id], null, id)
})

test('orelhas giradas (9°, os dois lados) ficam na caixa 2..62', () => {
  for (const skin of skins) {
    const p = G.earPivot(skin)
    if (!p) continue
    const ears = skin.body.filter((s) => s.part === 'ears').map((s) => ({ ...s, mirror: false }))
    const box = G.drawnBox({ ...skin, body: ears, cheeks: [], faces: { idle: { eyes: [] } } }, 'idle', [])
    for (const c of corners(box)) {
      for (const deg of [G.GESTURE_PEAK.ears, 5]) {
        const [x, y] = rotate(c, deg, p)
        // o lado espelhado gira espelhado: mesmo y, x espelhado em 32
        assert.ok(inside(x, y) && inside(64 - x, y), `${skin.id} ${deg}°: ${x.toFixed(2)},${y.toFixed(2)}`)
        assert.ok(Math.hypot(x - c[0], y - c[1]) <= reachUnits(26) + EPS, `${skin.id}: anda ${Math.hypot(x - c[0], y - c[1]).toFixed(2)}`)
      }
    }
  }
})

// Ponto (x, y) no pico de cada gesto, com o pivô no chão (32, GROUND_Y): como o CSS faz
const ground = () => G.GROUND_Y
const atHop = ([x, y], f) => [32 + (x - 32) * f.lift, ground() + (y - ground()) * f.lift - f.hop]
const atSquash = ([x, y], f, k = 1) => [32 + (x - 32) * (1 + f.squashX * k), ground() + (y - ground()) * (1 - f.squashY * k)]
const atTilt = ([x, y], f) => [x + (ground() - y) * Math.tan((f.tilt * Math.PI) / 180), y]

test('pulinho, inclinação e tremida cabem na caixa 2..62 e andam no máximo 2 px, em todo bicho, humor e combinação de enfeites', () => {
  assert.ok(skins.length >= 1)
  let checked = 0
  for (const skin of skins) {
    for (const mood of MOOD_ORDER) {
      for (const accessories of combos) {
        const box = G.drawnBox(skin, mood, accessories)
        assert.ok(corners(box).every(([x, y]) => inside(x, y)), `${skin.id} ${mood}: caixa parada ${box}`)
        for (const size of [22, 24, 26]) {
          const fit = G.fitGesture(box, size)
          const reach = reachUnits(size)
          const where = `${skin.id} ${mood} [${accessories.map((a) => a.id)}] ${size}px`
          const [x0, y0, x1, y1] = box
          // pulinho (pico, amassar e aterrissar) e inclinação: cada canto da caixa dentro de 2..62 e andando até 2 px
          const peaks = [['pulinho', (c) => atHop(c, fit)], ['amassar', (c) => atSquash(c, fit)], ['aterrissar', (c) => atSquash(c, fit, 0.6)], ['inclinação', (c) => atTilt(c, fit)]]
          for (const [label, move] of peaks) {
            for (const c of corners(box)) {
              const [x, y] = move(c)
              assert.ok(inside(x, y), `${where}: ${label} sai em ${x.toFixed(2)},${y.toFixed(2)} (${JSON.stringify(fit)})`)
              assert.ok(Math.hypot(x - c[0], y - c[1]) <= reach + EPS, `${where}: ${label} anda ${Math.hypot(x - c[0], y - c[1]).toFixed(2)}`)
            }
          }
          assert.ok(fit.lift >= 1 - G.GESTURE_PEAK.shrink - EPS && fit.lift <= 1, `${where}: encolhe ${fit.lift}`)
          // tremida
          assert.ok(x0 - fit.shake >= min - EPS && x1 + fit.shake <= max + EPS && fit.shake <= reach + EPS, `${where}: tremida ${fit.shake}`)
          checked++
        }
      }
    }
  }
  assert.ok(checked > 100)
})

test('o gesto aparece de verdade (não é zerado), com ou sem enfeite: pés sobem ≥ 3, topo anda ≥ 1,5 na inclinação, tremida ≥ 1,2', () => {
  for (const skin of skins) {
    for (const accessories of combos) {
      for (const mood of ['done', 'waiting', 'limit']) {
        const box = G.drawnBox(skin, mood, accessories)
        const fit = G.fitGesture(box, 26)
        const where = `${skin.id} ${mood} [${accessories.map((a) => a.id)}]`
        const feet = box[3] - atHop([32, box[3]], fit)[1]
        assert.ok(feet >= 3, `${where}: pés sobem ${feet.toFixed(2)}`)
        const top = atTilt([32, box[1]], fit)[0] - 32
        // robô: só 1,9 de folga do lado (antena e parafusos largos); os outros entortam bem mais
        assert.ok(top >= (skin.id === 'robo' ? 1.5 : 3), `${where}: inclinação ${fit.tilt}° (topo anda ${top.toFixed(2)})`)
        assert.ok(fit.shake >= 1.2, `${where}: tremida ${fit.shake}`)
      }
    }
  }
})

test('variáveis de CSS: números sem unidade e o pivô das orelhas em px', () => {
  const vars = G.gestureVars({ hop: 4, lift: 0.95, squashX: 0.05, squashY: 0.08, tilt: 6, shake: 1.6 }, [18.6, 28.7])
  assert.deepEqual(vars, { '--neko-hop': 4, '--neko-lift': 0.95, '--neko-sx': 0.05, '--neko-sy': 0.08, '--neko-tilt': 6, '--neko-shake': 1.6, '--neko-ear-x': '18.6px', '--neko-ear-y': '28.7px' })
  assert.equal('--neko-ear-x' in G.gestureVars({ hop: 0, lift: 1, squashX: 0, squashY: 0, tilt: 0, shake: 0 }, null), false)
})

test('CSS dos gestos: uma iteração só, até 1 s, só transform e opacity, durações e picos iguais aos do TS', () => {
  const css = fs.readFileSync(new URL('../../src/styles/neko-gestures.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/infinite/.test(css), 'nada infinito')
  const anims = [...css.matchAll(/animation:\s*([a-z-]+)\s+(\d+)ms[^;]*?\s(\d+);/g)].map((m) => ({ name: m[1], ms: Number(m[2]), count: m[3] }))
  assert.equal(anims.length, 7)
  for (const a of anims) {
    assert.equal(a.count, '1', a.name)
    assert.ok(a.ms <= 1000, `${a.name}: ${a.ms} ms`)
  }
  const ms = Object.fromEntries(anims.map((a) => [a.name.replace('neko-', ''), a.ms]))
  for (const [name, duration] of Object.entries(G.GESTURE_MS)) assert.equal(ms[name], duration, name)
  assert.equal(ms.mark, G.GESTURE_MS.tilt, 'o "!" dura a inclinação')
  // dentro dos @keyframes: só transform e opacity
  for (const block of css.matchAll(/@keyframes\s+([a-z-]+)\s*\{([\s\S]*?\}\s*)\}/g)) {
    for (const prop of block[2].matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(prop[1]), `${block[1]}: ${prop[1]}`)
  }
  // picos fixos do CSS = os do TS
  assert.ok(css.includes(`rotate(${G.GESTURE_PEAK.ears}deg)`), 'orelhas')
  assert.ok(css.includes(`translateX(${G.GESTURE_PEAK.look}px)`), 'olhar')
  assert.ok(css.includes(`translateY(-${G.GESTURE_PEAK.glasses}px)`), 'óculos')
  // menos movimento no sistema: tudo parado
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*animation: none !important/)
})
