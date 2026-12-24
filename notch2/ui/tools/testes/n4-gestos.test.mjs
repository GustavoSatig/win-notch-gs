// Gestos do Neko (N4 e N6, hooks/use-neko-gesture.ts, lib/neko-presence.ts e styles/neko-gestures.css): qual gesto sai em cada troca
// de humor, as esperas do "de vez em quando" e do balanço, quando o Gustavo "voltou ao note", as amplitudes que cabem na caixa 2..62 e
// em 2 px em todo bicho embutido com qualquer combinação de enfeites, e o CSS (uma iteração só, até 1 s, só transform e opacity,
// durações e picos iguais aos do TS) e o "Ver os gestos" dos Ajustes (lib/neko-gesture-demo.ts: ordem, esperas, o que se pula, parar,
// quem toca e a escolha de Gestos que não conta) e o aceno do dia (MR4, lib/neko-greeting.ts: dia que vira às 5 h, uma vez por dia,
// aceno contra espreguiçar, patinha na caixa 2..62 e até 2 px em todo bicho).
// Rodar (em notch2/ui): node --test tools/testes/*.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

globalThis.window ??= {} // lib/bridge.ts procura o host em window ao carregar (sem host = transporte vazio)
const G = await import('../../src/hooks/use-neko-gesture.ts')
const P = await import('../../src/lib/neko-presence.ts')
const D = await import('../../src/lib/neko-gesture-demo.ts')
const W = await import('../../src/lib/neko-greeting.ts')
const { finishedWorkMs } = await import('../../src/lib/claude.ts')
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

test('troca de humor: Feliz pula (duplo depois de trabalho longo), Curioso inclina, Bravo treme, Com sono cochila, Focado desce os óculos (só com óculos); o resto nada', () => {
  const g = (from, to, glasses = false, worked = 0) => G.eventGesture(from, to, glasses, worked)
  assert.equal(g('idle', 'done'), 'hop')
  assert.equal(g('working', 'waiting'), 'tilt')
  assert.equal(g('idle', 'limit'), 'shake')
  assert.equal(g('idle', 'sleepy'), 'snooze')
  assert.equal(g('idle', 'working', true), 'glasses')
  assert.equal(g('idle', 'working', false), null)
  for (const to of ['idle', 'tired']) assert.equal(g('done', to, true), null, to)
  for (const m of MOOD_ORDER) assert.equal(g(m, m, true), null, 'sem troca: ' + m)
})

test('pulinho duplo: só no Feliz e só quando o trabalho durou LONG_WORK_MS ou mais (2 min); o resto segue igual', () => {
  assert.equal(G.LONG_WORK_MS, 120_000)
  const g = (worked, to = 'done') => G.eventGesture('working', to, true, worked)
  assert.equal(g(0), 'hop')
  assert.equal(g(G.LONG_WORK_MS - 1), 'hop')
  assert.equal(g(G.LONG_WORK_MS), 'hop2')
  assert.equal(g(60 * 60_000), 'hop2')
  assert.equal(G.eventGesture('working', 'done', true), 'hop', 'sem a duração: pulinho simples')
  // o trabalho longo não muda os outros humores
  assert.equal(g(G.LONG_WORK_MS, 'waiting'), 'tilt')
  assert.equal(g(G.LONG_WORK_MS, 'limit'), 'shake')
  assert.equal(g(G.LONG_WORK_MS, 'sleepy'), 'snooze')
})

test('de vez em quando: 30 a 60 s; orelhas só em bicho com orelha espelhada', () => {
  assert.equal(G.idleDelay(() => 0), 30_000)
  assert.ok(G.idleDelay(() => 0.9999) < 60_000)
  assert.ok(G.idleDelay(() => 0.9999) >= 59_000)
  assert.deepEqual(G.idleGestures(null), ['look'])
  assert.deepEqual(G.idleGestures([18, 27]), ['look', 'ears'])
})

test('balançar com a música: a cada 8 a 12 s', () => {
  assert.equal(G.swayDelay(() => 0), 8_000)
  assert.ok(G.swayDelay(() => 0.9999) < 12_000)
  assert.ok(G.swayDelay(() => 0.9999) >= 11_000)
  assert.equal(G.GESTURE_MS.sway, 900)
})

test('voltou ao note: janela à vista de novo ou Modo Jogo desligado depois de 10 min, ou mexer no notch depois de 30 min parado', () => {
  assert.equal(P.STRETCH_AWAY_MS, 10 * 60_000)
  assert.equal(P.STRETCH_IDLE_MS, 30 * 60_000)
  let t = 1_000_000
  const p = P.createPresence(() => t)
  // interação: só vale depois de STRETCH_IDLE_MS sem nenhuma; a que acabou de valer não se repete
  t += 5_000; assert.equal(p.activity(), false)
  t += P.STRETCH_IDLE_MS - 1; assert.equal(p.activity(), false, 'um ms a menos')
  t += P.STRETCH_IDLE_MS; assert.equal(p.activity(), true)
  assert.equal(p.activity(), false)
  // janela escondida: voltar antes de 10 min não vale; depois vale, uma vez só
  assert.equal(p.hidden(true), false)
  t += P.STRETCH_AWAY_MS - 1; assert.equal(p.hidden(false), false, 'curta')
  assert.equal(p.hidden(true), false)
  t += 1_000
  assert.equal(p.hidden(true), false, 'aviso repetido não reinicia a contagem')
  t += P.STRETCH_AWAY_MS
  assert.equal(p.hidden(false), true)
  assert.equal(p.hidden(false), false, 'aviso repetido de "à vista" não vale')
  // voltar conta como interação: logo depois, mexer no notch não é "parado há muito"
  t += 1_000; assert.equal(p.activity(), false)
  // Modo Jogo: o mesmo, por tempo ligado
  assert.equal(p.game(false), false, 'desligado sem ter ligado')
  assert.equal(p.game(true), false)
  t += P.STRETCH_AWAY_MS - 1; assert.equal(p.game(false), false, 'jogo curto')
  assert.equal(p.game(true), false)
  t += P.STRETCH_AWAY_MS; assert.equal(p.game(false), true)
  // avisos repetidos de "desligado" (o host reenvia) não zeram a contagem de "parado"
  t += P.STRETCH_IDLE_MS - 1_000; assert.equal(p.game(false), false)
  t += 2_000; assert.equal(p.activity(), true)
})

test('trabalho terminado: quanto durou o último que ainda deixa o Neko Feliz (3 min), 0 se não há ou falta o início', () => {
  const now = 50_000_000
  const s = (state, startedAt, finishedAt, updatedAt = finishedAt ?? now - 1000) => ({ id: 'x', state, startedAt, finishedAt, updatedAt })
  assert.equal(finishedWorkMs([], now), 0)
  assert.equal(finishedWorkMs([s('done', now - 400_000, now - 30_000)], now), 370_000)
  assert.equal(finishedWorkMs([s('done', now - 400_000, now - 179_999)], now), 220_001)
  assert.equal(finishedWorkMs([s('done', now - 600_000, now - 180_000)], now), 0, 'pronta há 3 min: o Neko já não está Feliz')
  assert.equal(finishedWorkMs([s('done', undefined, now - 1_000)], now), 0, 'sem horário de início')
  assert.equal(finishedWorkMs([s('done', now - 5_000, undefined, now - 1_000)], now), 0, 'sem horário de fim')
  assert.equal(finishedWorkMs([s('working', now - 400_000, undefined), s('waiting', now - 400_000, undefined)], now), 0)
  // várias prontas: vale a que terminou por último
  const long = s('done', now - 900_000, now - 100_000)
  const short = s('done', now - 25_000, now - 5_000)
  assert.equal(finishedWorkMs([long, short], now), 20_000)
  assert.equal(finishedWorkMs([short, long], now), 20_000)
  assert.equal(finishedWorkMs([long, s('working', now - 400_000, undefined)], now), 800_000)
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
const atStretch = ([x, y], f) => [32 + (x - 32) * (1 - f.stretch * 0.5), ground() + (y - ground()) * (1 + f.stretch)]
const atSway = ([x, y], f, dir) => [x + dir * (ground() - y) * Math.tan((f.sway * Math.PI) / 180), y] // skewX(±sway) a partir do chão

test('pulinho (simples e duplo), inclinação, tremida, esticar e balanço cabem na caixa 2..62 e andam no máximo 2 px, em todo bicho, humor e combinação de enfeites', () => {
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
          // (o pulinho duplo repete o pico, o amassar e a aterrissagem do simples e agacha de novo a 0,8: nada passa disso; o esticar agacha
          // no amassar inteiro e depois estica)
          const peaks = [
            ['pulinho', (c) => atHop(c, fit)], ['amassar', (c) => atSquash(c, fit)], ['aterrissar', (c) => atSquash(c, fit, 0.6)],
            ['agachar de novo', (c) => atSquash(c, fit, 0.8)], ['inclinação', (c) => atTilt(c, fit)],
            ['esticar', (c) => atStretch(c, fit)], ['balanço para um lado', (c) => atSway(c, fit, 1)], ['balanço para o outro', (c) => atSway(c, fit, -1)],
          ]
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

test('esticar e balançar aparecem de verdade: o agachar do esticar baixa o topo ≥ 3; estica ≥ 1,9 se há folga no topo (≥ 4); o balanço anda ≥ 1,5 (3 fora o robô)', () => {
  let weakStretch = 0
  for (const skin of skins) {
    for (const mood of MOOD_ORDER) {
      for (const accessories of combos) {
        const box = G.drawnBox(skin, mood, accessories)
        const where = `${skin.id} ${mood} [${accessories.map((a) => a.id)}]`
        for (const size of [22, 26]) {
          const fit = G.fitGesture(box, size)
          const tall = G.GROUND_Y - box[1]
          if (size === 26) {
            assert.ok(tall * fit.squashY >= 3, `${where}: agachar baixa ${(tall * fit.squashY).toFixed(2)}`)
            const rise = box[1] - atStretch([32, box[1]], fit)[1]
            if (box[1] >= 4) assert.ok(rise >= 1.9, `${where}: esticar sobe ${rise.toFixed(2)}`)
            else weakStretch++
            const swing = Math.abs(atSway([32, box[1]], fit, 1)[0] - 32)
            assert.ok(swing >= (skin.id === 'robo' ? 1.5 : 3), `${where}: balanço ${fit.sway}° (topo anda ${swing.toFixed(2)})`)
          }
          assert.ok(fit.stretch >= 0 && fit.sway >= 0, where)
        }
      }
    }
  }
  assert.ok(weakStretch > 0, 'com gorro ou coroa o topo encosta na borda: o esticar vira só o agachar e voltar (como o pulinho encolhe)')
})

test('variáveis de CSS: números sem unidade e o pivô das orelhas em px', () => {
  const vars = G.gestureVars({ hop: 4, lift: 0.95, squashX: 0.05, squashY: 0.08, tilt: 6, shake: 1.6, stretch: 0.07, sway: 4.5 }, [18.6, 28.7])
  assert.deepEqual(vars, { '--neko-hop': 4, '--neko-lift': 0.95, '--neko-sx': 0.05, '--neko-sy': 0.08, '--neko-tilt': 6, '--neko-shake': 1.6, '--neko-stretch': 0.07, '--neko-sway': 4.5, '--neko-ear-x': '18.6px', '--neko-ear-y': '28.7px' })
  assert.equal('--neko-ear-x' in G.gestureVars({ hop: 0, lift: 1, squashX: 0, squashY: 0, tilt: 0, shake: 0, stretch: 0, sway: 0 }, null), false)
})

test('cochilo: os 3 "Z" (com contorno e deriva) ficam dentro da caixa 2..62, sem se encostar, e o último termina no fim do gesto', () => {
  const half = G.SNOOZE_STROKE.outline / 2
  const { snoozeDrift: dx, snoozeRise: dy } = G.GESTURE_PEAK
  assert.equal(G.SNOOZE_Z.length, 3)
  const boxes = G.SNOOZE_Z.map((z) => [z.x, z.y, z.x + z.size, z.y + z.size])
  for (const [x0, y0, x1, y1] of boxes) {
    assert.ok(x0 - half - dx >= min - EPS && y0 - half - dy >= min - EPS && x1 + half + dx <= max + EPS && y1 + half + dy <= max + EPS, `Z ${[x0, y0, x1, y1]} sai da caixa`)
  }
  for (let i = 1; i < boxes.length; i++) {
    const [a, b] = [boxes[i - 1], boxes[i]]
    // um Z depois do outro, subindo para a direita; os contornos (meia largura de cada lado) não se encostam
    const gapX = b[0] - a[2]
    const gapY = a[1] - b[3]
    assert.ok(b[1] < a[1] && b[0] > a[0], `Z ${i} sobe para a direita`)
    assert.ok(Math.hypot(Math.max(gapX, 0), Math.max(gapY, 0)) >= 2 * half, `Z ${i} encosta no anterior (${gapX}, ${gapY})`)
  }
  assert.equal(G.snoozePath({ x: 40, y: 19, size: 8 }), 'M40 19h8l-8 8h8')
  assert.equal(G.SNOOZE_Z_MS + (G.SNOOZE_Z.length - 1) * G.SNOOZE_STAGGER_MS, G.GESTURE_MS.snooze)
})

test('CSS dos gestos: uma iteração só, até 1 s, só transform e opacity, durações e picos iguais aos do TS', () => {
  const css = fs.readFileSync(new URL('../../src/styles/neko-gestures.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  assert.ok(!/infinite/.test(css), 'nada infinito')
  const anims = [...css.matchAll(/animation:\s*([a-z0-9-]+)\s+(\d+)ms[^;]*?\s(\d+);/g)].map((m) => ({ name: m[1], ms: Number(m[2]), count: m[3] }))
  assert.equal(anims.length, 12)
  for (const a of anims) {
    assert.equal(a.count, '1', a.name)
    assert.ok(a.ms <= 1000, `${a.name}: ${a.ms} ms`)
  }
  for (const [name, duration] of Object.entries(G.GESTURE_MS)) assert.ok(duration <= 900, `${name}: ${duration} ms (o limite dos gestos é 900)`)
  const ms = Object.fromEntries(anims.map((a) => [a.name.replace('neko-', ''), a.ms]))
  for (const [name, duration] of Object.entries(G.GESTURE_MS)) if (name !== 'snooze') assert.equal(ms[name], duration, name) // o cochilo são 3 "Z"
  assert.equal(ms.mark, G.GESTURE_MS.tilt, 'o "!" dura a inclinação')
  // cochilo: cada "Z" dura SNOOZE_Z_MS, com atraso de SNOOZE_STAGGER_MS a mais que o anterior (o último termina em GESTURE_MS.snooze)
  assert.equal(ms.snooze, G.SNOOZE_Z_MS)
  const delays = [...css.matchAll(/\.neko-gesture-z:nth-child\((\d)\)\s*\{\s*animation-delay:\s*(\d+)ms/g)].map((m) => [Number(m[1]), Number(m[2])])
  assert.deepEqual(delays, G.SNOOZE_Z.slice(1).map((_, i) => [i + 2, (i + 1) * G.SNOOZE_STAGGER_MS]))
  assert.match(css, /\.neko-gesture-z\s*\{\s*opacity:\s*0;/, '"Z" invisível fora da animação')
  // dentro dos @keyframes: só transform e opacity
  for (const block of css.matchAll(/@keyframes\s+([a-z0-9-]+)\s*\{([\s\S]*?\}\s*)\}/g)) {
    for (const prop of block[2].matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(prop[1]), `${block[1]}: ${prop[1]}`)
  }
  // picos fixos do CSS = os do TS
  assert.ok(css.includes(`rotate(${G.GESTURE_PEAK.ears}deg)`), 'orelhas')
  assert.ok(css.includes(`translateX(${G.GESTURE_PEAK.look}px)`), 'olhar')
  assert.ok(css.includes(`translateY(-${G.GESTURE_PEAK.glasses}px)`), 'óculos')
  // cochilo: a deriva dos "Z" é a que o teste de caixa considera (começa um pouco abaixo e à esquerda, termina acima e à direita)
  const { snoozeDrift: dx, snoozeRise: dy } = G.GESTURE_PEAK
  assert.ok(css.includes(`translate(-${dx}px, ${dy}px)`) && css.includes(`translate(${dx}px, -${dy}px)`), 'deriva do cochilo')
  // aceno: a patinha gira em volta do pé (o pivô do CSS é o pé da patinha), 900 ms, uma vez; o pixel art anda no lugar de girar
  assert.equal(ms.wave, 900)
  assert.ok(css.includes(`transform-origin: ${G.WAVE_PAW.cx}px ${G.WAVE_PAW.bottom}px`), 'pivô da patinha = o pé')
  assert.match(css, /\.neko-gesture-paw\s*\{\s*opacity:\s*0;/, 'patinha invisível fora da animação')
  assert.ok(css.includes('rotate(calc(var(--neko-wave, 0) * 1deg))') && css.includes('translateX(calc(var(--neko-wave-step, 0) * 1px))'))
  // menos movimento no sistema: tudo parado
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*animation: none !important/)
})

// ---------- Ver os gestos (Ajustes › Neko › Aparência) ----------

const FULL = { glasses: true, ears: true }

// Relógio de mentira: set/clear como o do navegador; advance anda o tempo e dispara o que vence, na ordem
function fakeClock() {
  let now = 0
  let seq = 0
  const queue = new Map()
  return {
    get now() { return now },
    pending: () => queue.size,
    timers: {
      set: (fn, ms) => { const id = ++seq; queue.set(id, { at: now + ms, fn }); return id },
      clear: (id) => { queue.delete(id) },
    },
    advance(ms) {
      const end = now + ms
      for (;;) {
        const next = [...queue.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!next) break
        queue.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = end
    },
  }
}

test('ver os gestos: a ordem pedida, um nome em português por gesto, todos os gestos do Neko', () => {
  assert.deepEqual(D.DEMO_ORDER, ['hop', 'hop2', 'wave', 'tilt', 'shake', 'glasses', 'look', 'ears', 'stretch', 'snooze', 'sway'])
  assert.deepEqual([...D.DEMO_ORDER].sort(), Object.keys(G.GESTURE_MS).sort(), 'nenhum gesto fica de fora nem repetido')
  assert.deepEqual(Object.keys(D.DEMO_LABEL).sort(), Object.keys(G.GESTURE_MS).sort())
  assert.deepEqual(D.DEMO_ORDER.map((name) => D.DEMO_LABEL[name]), [
    'Pulinho', 'Pulinho duplo', 'Acenar', 'Inclinar com "!"', 'Tremer', 'Óculos descendo', 'Olhar pro lado', 'Mexer as orelhas', 'Espreguiçar', 'Cochilar com "Zzz"', 'Balançar',
  ])
  assert.equal(D.DEMO_GAP_MS, 1_500)
})

test('ver os gestos: pula o que não se aplica ao bicho e a contagem usa só os que tocam', () => {
  assert.deepEqual(D.demoSteps(FULL), [...D.DEMO_ORDER])
  assert.deepEqual(D.demoSteps({ glasses: true, ears: false }), D.DEMO_ORDER.filter((name) => name !== 'ears'))
  assert.deepEqual(D.demoSteps({ glasses: false, ears: true }), D.DEMO_ORDER.filter((name) => name !== 'glasses'))
  assert.deepEqual(D.demoSteps({ glasses: false, ears: false }), ['hop', 'hop2', 'wave', 'tilt', 'shake', 'look', 'stretch', 'snooze', 'sway'])
  assert.equal(D.demoText({ name: 'hop', index: 0, total: 11 }), 'Agora: Pulinho (1 de 11)')
  const noEars = D.demoSteps({ glasses: true, ears: false })
  assert.equal(D.demoText({ name: 'stretch', index: noEars.indexOf('stretch'), total: noEars.length }), 'Agora: Espreguiçar (8 de 10)')
  // cada bicho embutido: as orelhas entram só onde há pivô (earPivot), o resto toca sempre
  for (const skin of skins) {
    const steps = D.demoSteps({ glasses: true, ears: G.earPivot(skin) !== null })
    assert.equal(steps.includes('ears'), G.earPivot(skin) !== null, skin.id)
    assert.ok(steps.length >= 10, skin.id)
  }
})

test('ver os gestos: um por vez, cada um começa 1,5 s depois que o anterior acaba, e termina sozinho', () => {
  const clock = fakeClock()
  const log = []
  let endedAt = null
  D.runDemo({
    steps: D.demoSteps(FULL),
    durationOf: (name) => G.GESTURE_MS[name],
    play: (name) => log.push(['play', name, clock.now]),
    onStep: (step) => log.push(['step', step.name, clock.now, step.index, step.total]),
    onEnd: () => { endedAt = clock.now },
    timers: clock.timers,
  })
  assert.deepEqual(log, [['step', 'hop', 0, 0, 11], ['play', 'hop', 0]], 'o primeiro toca na hora, já com o andamento')
  clock.advance(60_000)
  const plays = log.filter((entry) => entry[0] === 'play')
  let at = 0
  assert.deepEqual(plays, D.DEMO_ORDER.map((name) => { const entry = ['play', name, at]; at += G.GESTURE_MS[name] + D.DEMO_GAP_MS; return entry }))
  assert.deepEqual(log.filter((entry) => entry[0] === 'step').map((entry) => [entry[1], entry[3], entry[4]]), D.DEMO_ORDER.map((name, i) => [name, i, 11]))
  // o andamento sai antes do gesto em cada passo
  assert.deepEqual(log.map((entry) => entry[0]), D.DEMO_ORDER.flatMap(() => ['step', 'play']))
  // gesto e espera: nenhum começa antes do anterior acabar
  for (let i = 1; i < plays.length; i++) assert.equal(plays[i][2] - plays[i - 1][2], G.GESTURE_MS[plays[i - 1][1]] + D.DEMO_GAP_MS)
  assert.equal(endedAt, plays[10][2] + G.GESTURE_MS.sway, 'termina quando o último gesto acaba')
  assert.ok(endedAt < 30_000, `o teste inteiro dura ${endedAt} ms`)
  assert.equal(clock.pending(), 0, 'nada fica agendado')
})

test('ver os gestos: sem orelhas toca 10 e conta "de 10"', () => {
  const clock = fakeClock()
  const seen = []
  D.runDemo({ steps: D.demoSteps({ glasses: true, ears: false }), durationOf: (name) => G.GESTURE_MS[name], play: () => {}, onStep: (step) => seen.push(D.demoText(step)), onEnd: () => {}, timers: clock.timers })
  clock.advance(60_000)
  assert.equal(seen.length, 10)
  assert.equal(seen[0], 'Agora: Pulinho (1 de 10)')
  assert.equal(seen[9], 'Agora: Balançar (10 de 10)')
  assert.ok(!seen.some((text) => text.includes('orelhas')))
})

test('ver os gestos: parar cancela o que falta e não conta como "terminou"; parar de novo não faz mal', () => {
  const clock = fakeClock()
  const played = []
  let ended = 0
  const stop = D.runDemo({ steps: D.demoSteps(FULL), durationOf: (name) => G.GESTURE_MS[name], play: (name) => played.push(name), onStep: () => {}, onEnd: () => { ended++ }, timers: clock.timers })
  clock.advance(G.GESTURE_MS.hop + D.DEMO_GAP_MS + 10)
  assert.deepEqual(played, ['hop', 'hop2'])
  stop()
  stop()
  clock.advance(60_000)
  assert.deepEqual(played, ['hop', 'hop2'])
  assert.equal(ended, 0)
  assert.equal(clock.pending(), 0)
  // parar depois de acabar sozinho também não faz mal
  const again = fakeClock()
  let endedAgain = 0
  const stopAgain = D.runDemo({ steps: ['hop'], durationOf: (name) => G.GESTURE_MS[name], play: () => {}, onStep: () => {}, onEnd: () => { endedAgain++ }, timers: again.timers })
  again.advance(60_000)
  stopAgain()
  assert.equal(endedAgain, 1)
})

test('ver os gestos: o canal entrega o gesto a quem assinou até cancelar a assinatura; a sequência usa o canal', () => {
  const a = []
  const b = []
  const offA = D.subscribeGesturePlay((name) => a.push(name))
  const offB = D.subscribeGesturePlay((name) => b.push(name))
  D.playGesture('hop')
  offA()
  D.playGesture('sway')
  offB()
  D.playGesture('look')
  assert.deepEqual(a, ['hop'])
  assert.deepEqual(b, ['hop', 'sway'])
  // sem "play", a sequência toca pelo canal
  const heard = []
  const off = D.subscribeGesturePlay((name) => heard.push(name))
  const clock = fakeClock()
  D.runDemo({ steps: ['hop', 'tilt'], durationOf: (name) => G.GESTURE_MS[name], onStep: () => {}, onEnd: () => {}, timers: clock.timers })
  clock.advance(60_000)
  off()
  assert.deepEqual(heard, ['hop', 'tilt'])
})

test('ver os gestos: quem toca — o Neko à vista, o de prévia dentro do painel; óculos, orelhas e pausas valem', () => {
  const free = { fit: FULL, preview: false, inPanel: false, paused: false }
  for (const name of D.DEMO_ORDER) assert.equal(D.demoAccepts(name, free), true, name)
  // dentro do painel aberto só o Neko de prévia (a lista de bichos e a faixa de humores dos Ajustes ficam parados)
  assert.equal(D.demoAccepts('hop', { ...free, inPanel: true }), false)
  assert.equal(D.demoAccepts('hop', { ...free, inPanel: true, preview: true }), true)
  // janela escondida, menos movimento, Modo Jogo e arrasto (paused) valem para todos
  assert.equal(D.demoAccepts('hop', { ...free, paused: true }), false)
  assert.equal(D.demoAccepts('hop', { ...free, inPanel: true, preview: true, paused: true }), false)
  // óculos sem óculos e orelhas sem pivô não tocam; o resto toca
  assert.equal(D.demoAccepts('glasses', { ...free, fit: { glasses: false, ears: true } }), false)
  assert.equal(D.demoAccepts('ears', { ...free, fit: { glasses: true, ears: false } }), false)
  assert.equal(D.demoAccepts('look', { ...free, fit: { glasses: false, ears: false } }), true)
})

test('ver os gestos: o gesto do teste aparece com qualquer escolha de Gestos, até "Nenhum"; o de evento não', () => {
  const forced = { name: 'hop', forced: true }
  const normal = { name: 'hop', forced: false }
  for (const gestures of ['none', 'events', 'all']) {
    const on = gestures !== 'none'
    assert.equal(G.shownGesture(forced, true, on), 'hop', gestures)
    assert.equal(G.shownGesture(normal, true, on), on ? 'hop' : null, gestures)
  }
  assert.equal(G.shownGesture(forced, false, true), null, 'Neko que não gesticula (painel com animação em loop, sombra) continua parado')
  assert.equal(G.shownGesture(null, true, true), null)
})

test('ver os gestos: o assinante do hook não lê a escolha de Gestos nem o "de vez em quando" e respeita as pausas', () => {
  const src = fs.readFileSync(new URL('../../src/hooks/use-neko-gesture.ts', import.meta.url), 'utf8')
  const sub = /subscribeGesturePlay\(([\s\S]*?)\}, \[([^\]]*)\]\)/.exec(src)
  assert.ok(sub, 'assinante do canal no hook')
  assert.ok(sub[1].includes('paused(true)'), 'janela escondida, menos movimento, Modo Jogo e arrasto valem; o painel é decidido por demoAccepts')
  assert.ok(sub[1].includes('demoAccepts'))
  assert.ok(!/\b(gestures|idle|on)\b/.test(sub[1]), 'não depende da escolha de Gestos')
  assert.equal(sub[2], 'enabled, preview, glasses, ears, target, run', 'dependências do assinante')
})

// ---------- Aceno do dia (Mão rápida › Neko acenando) ----------

const local = (y, mo, d, h, mi = 0, sec = 0) => new Date(y, mo, d, h, mi, sec).getTime()

test('aceno: o dia vira às 5 h (hora local); 4h59 ainda é o dia anterior', () => {
  assert.equal(W.GREETING_DAY_START_HOUR, 5)
  assert.equal(W.GREETING_KEY, 'notch.neko.greeting')
  assert.equal(W.greetingDay(local(2026, 11, 24, 14, 48)), '2026-12-24')
  assert.equal(W.greetingDay(local(2026, 11, 25, 4, 59, 59)), '2026-12-24')
  assert.equal(W.greetingDay(local(2026, 11, 25, 5, 0, 0)), '2026-12-25')
  assert.equal(W.greetingDay(local(2026, 0, 1, 2, 0)), '2025-12-31', 'virada do ano')
  assert.equal(W.greetingDay(local(2026, 2, 1, 3, 0)), '2026-02-28', 'virada do mês')
})

test('aceno: devido quando o dia salvo não é o de hoje (sem dia, dia velho ou lixo no disco)', () => {
  const now = local(2026, 11, 24, 14, 48)
  assert.equal(W.greetingDue(null, now), true)
  assert.equal(W.greetingDue(undefined, now), true)
  assert.equal(W.greetingDue('', now), true)
  assert.equal(W.greetingDue('lixo', now), true)
  assert.equal(W.greetingDue('2026-12-23', now), true)
  assert.equal(W.greetingDue('2026-12-24', now), false)
  // virada às 5 h: às 4h59 do dia 25 o aceno do dia 24 ainda vale; às 5h00 volta a ser devido
  assert.equal(W.greetingDue('2026-12-24', local(2026, 11, 25, 4, 59, 59)), false)
  assert.equal(W.greetingDue('2026-12-24', local(2026, 11, 25, 5, 0, 0)), true)
  // madrugada de antes das 5 h pertence ao dia anterior
  assert.equal(W.greetingDue('2026-12-23', local(2026, 11, 24, 3, 10)), false)
})

test('aceno: a próxima virada é sempre as 5 h seguintes', () => {
  assert.equal(W.nextGreetingAt(local(2026, 11, 24, 14, 48)), local(2026, 11, 25, 5, 0))
  assert.equal(W.nextGreetingAt(local(2026, 11, 25, 4, 59, 59)), local(2026, 11, 25, 5, 0))
  assert.equal(W.nextGreetingAt(local(2026, 11, 25, 5, 0, 0)), local(2026, 11, 26, 5, 0), 'às 5h em ponto a próxima já é a do outro dia')
  assert.equal(W.nextGreetingAt(local(2026, 11, 31, 20, 0)), local(2027, 0, 1, 5, 0))
  // a virada é a que o greetingDay usa
  const next = W.nextGreetingAt(local(2026, 11, 24, 14, 48))
  assert.notEqual(W.greetingDay(next - 1), W.greetingDay(next))
})

test('aceno: uma vez por dia — o dia só é gravado quando o aceno sai, e relido na hora', () => {
  const disk = { day: null, reads: 0, writes: [] }
  const store = { get: () => { disk.reads++; return disk.day }, set: (d) => { disk.day = d; disk.writes.push(d) } }
  const g = W.createGreeting(store)
  const t0 = local(2026, 11, 24, 9, 0)
  assert.equal(g.pending(t0), true, 'primeira vez do dia')
  assert.equal(g.pending(t0 + 1000), true, 'devido não grava nada: segue devido até acenar')
  assert.deepEqual(disk.writes, [])
  assert.equal(g.claim(t0 + 2000), true)
  assert.deepEqual(disk.writes, ['2026-12-24'])
  assert.equal(g.pending(t0 + 3000), false)
  assert.equal(g.claim(t0 + 4000), false, 'o mesmo dia não acena duas vezes')
  assert.equal(disk.writes.length, 1)
  // mouse passando (pending) não lê o disco de novo: só o horário da memória
  const reads = disk.reads
  for (let i = 0; i < 1000; i++) g.pending(t0 + 5000 + i)
  assert.equal(disk.reads, reads, 'pointermove não lê o disco')
  // virou o dia: devido de novo, às 5 h
  assert.equal(g.pending(local(2026, 11, 25, 4, 59)), false)
  assert.equal(g.pending(local(2026, 11, 25, 5, 0)), true)
  assert.equal(g.claim(local(2026, 11, 25, 5, 1)), true)
  assert.deepEqual(disk.writes, ['2026-12-24', '2026-12-25'])
})

test('aceno: abrir com o dia de hoje já gravado não acena; dia velho no disco acena', () => {
  const t = local(2026, 11, 24, 9, 0)
  const today = W.createGreeting({ get: () => '2026-12-24', set: () => { throw new Error('não grava') } })
  assert.equal(today.pending(t), false)
  assert.equal(today.claim(t), false)
  const old = W.createGreeting({ get: () => '2026-12-23', set: () => {} })
  assert.equal(old.pending(t), true)
})

test('aceno: duas janelas de "Os dois" — a que chega depois relê o disco e não acena de novo', () => {
  const disk = { day: null }
  const store = { get: () => disk.day, set: (d) => { disk.day = d } }
  const notch = W.createGreeting(store)
  const dock = W.createGreeting(store)
  const t = local(2026, 11, 24, 9, 0)
  assert.equal(notch.pending(t), true)
  assert.equal(dock.pending(t), true, 'as duas acham que é devido ao abrir')
  assert.equal(notch.claim(t + 1200), true)
  assert.equal(dock.pending(t + 1300), true, 'a memória do dock ainda diz devido')
  assert.equal(dock.claim(t + 1300), false, 'mas ao tentar acenar ele relê o disco')
  assert.equal(dock.pending(t + 1400), false)
})

test('aceno: sem armazenamento (leitura ou gravação falham) vale só na memória da página, sem estourar erro', () => {
  const g = W.createGreeting({ get: () => { throw new Error('sem localStorage') }, set: () => { throw new Error('sem localStorage') } })
  const t = local(2026, 11, 24, 9, 0)
  assert.equal(g.pending(t), true)
  assert.equal(g.claim(t), true)
  assert.equal(g.pending(t + 1000), false)
  assert.equal(g.claim(t + 2000), false, 'nesta página acena uma vez só')
})

test('aceno × espreguiçar: o aceno ganha quando os dois vencem juntos; sem aceno devido, o espreguiçar segue como antes', () => {
  const base = { now: 1000, wavePending: true, waveFrom: 500, waveUntil: 31_000, hand: false, stretchOn: true, stretchUntil: 31_000 }
  assert.equal(W.arrivalChoice(base), 'wave', 'os dois devidos: o aceno ganha')
  assert.equal(W.arrivalChoice({ ...base, stretchOn: false }), 'wave', 'Só nos eventos: o aceno vale, o espreguiçar não')
  assert.equal(W.arrivalChoice({ ...base, wavePending: false }), 'stretch', 'aceno já dado hoje: o espreguiçar de sempre')
  assert.equal(W.arrivalChoice({ ...base, wavePending: false, stretchOn: false }), null)
  assert.equal(W.arrivalChoice({ ...base, wavePending: false, stretchUntil: 0 }), null, 'nada devido')
  // a espera da abertura: o aceno devido espera (e o espreguiçar espera junto)
  assert.equal(W.arrivalChoice({ ...base, now: 400 }), 'settle')
  assert.equal(W.arrivalChoice({ ...base, now: 500 }), 'wave')
  // passou do prazo de 30 s sem hora livre: desiste do aceno (volta no próximo "chegou")
  assert.equal(W.arrivalChoice({ ...base, now: 31_000 }), null)
  // patinha ocupada (computer use): não acena; o espreguiçar devido vale
  assert.equal(W.arrivalChoice({ ...base, hand: true }), 'stretch')
  assert.equal(W.arrivalChoice({ ...base, hand: true, stretchOn: false }), null)
})

test('aceno: gesto de 900 ms, sai do "de vez em quando" e dos eventos de humor (só a chegada acena)', () => {
  assert.equal(G.GESTURE_MS.wave, 900)
  for (const from of MOOD_ORDER) for (const to of MOOD_ORDER) assert.notEqual(G.eventGesture(from, to, true, 600_000), 'wave')
  for (const ears of [null, [18, 27]]) assert.ok(!G.idleGestures(ears).includes('wave'))
  const src = fs.readFileSync(new URL('../../src/hooks/use-neko-gesture.ts', import.meta.url), 'utf8')
  // pointermove só compara horários: nada de ler o disco no ouvinte (a leitura vem do createGreeting, uma vez)
  assert.ok(!/localStorage/.test(src.replace(/get: \(\) => window\.localStorage\.getItem[^\n]*\n\s*set: [^\n]*\n/, '')), 'o disco só é tocado dentro do createGreeting')
})

// Patinha: cada canto da cápsula, parada e nos picos do giro (±14° em volta do pé), fica na caixa 2..62 e anda até 2 px em 22, 24 e 26 px
const pawCorners = () => {
  const { cx, top, bottom, w, sw } = G.WAVE_PAW
  const h = sw / 2
  return [[cx - w / 2 - h, top - h], [cx + w / 2 + h, top - h], [cx - w / 2 - h, bottom], [cx + w / 2 + h, bottom]]
}

test('aceno: a patinha (com o contorno) cabe na caixa 2..62 parada e girada, e anda até 2 px em 22, 24 e 26 px', () => {
  const { cx, bottom } = G.WAVE_PAW
  const pivot = [cx, bottom]
  for (const c of pawCorners()) {
    assert.ok(inside(c[0], c[1]), `parada: ${c}`)
    for (const deg of [G.GESTURE_PEAK.wave, -G.GESTURE_PEAK.wave]) {
      const [x, y] = rotate(c, deg, pivot)
      assert.ok(inside(x, y), `${deg}°: ${x.toFixed(2)},${y.toFixed(2)}`)
      for (const size of [22, 24, 26]) assert.ok(Math.hypot(x - c[0], y - c[1]) <= reachUnits(size) + EPS, `${deg}° ${size}px: anda ${Math.hypot(x - c[0], y - c[1]).toFixed(2)}`)
    }
    // pixel art: anda para os lados GESTURE_PEAK.waveStep unidades, sem girar
    for (const dir of [1, -1]) {
      const x = c[0] + dir * G.GESTURE_PEAK.waveStep
      assert.ok(inside(x, c[1]), `passo ${dir}: ${x}`)
      for (const size of [22, 24, 26]) assert.ok(G.GESTURE_PEAK.waveStep <= reachUnits(size) + EPS, `passo ${size}px`)
    }
  }
  assert.equal(G.GESTURE_PEAK.wave, 14)
  assert.equal(G.GESTURE_PEAK.waveStep, 2)
})

test('aceno: a patinha aparece (pelo menos 3 unidades de giro no topo) e toca a lateral direita do corpo em todo bicho embutido', () => {
  const { cx, top, bottom } = G.WAVE_PAW
  const swing = Math.abs(rotate([cx, top], G.GESTURE_PEAK.wave, [cx, bottom])[0] - cx)
  assert.ok(swing >= 3, `o topo da patinha anda ${swing.toFixed(2)}`)
  assert.ok(skins.length >= 5)
  for (const skin of skins) {
    // a patinha toca a lateral direita do corpo (o centro dela cai dentro da caixa do corpo ou a menos de 1 unidade dela)
    const [x0, , x1] = G.drawnBox({ ...skin, cheeks: [], faces: { idle: { eyes: [] } } }, 'idle', [])
    assert.ok(cx - G.WAVE_PAW.w / 2 < x1 + 1 && cx + G.WAVE_PAW.w / 2 > x1 - 6, `${skin.id}: a patinha (${cx}) não fica na lateral direita do corpo (${x0.toFixed(1)}..${x1.toFixed(1)})`)
  }
})

test('aceno: variáveis de CSS — os bichos de traço giram, o pixel art anda (um dos dois é sempre zero)', () => {
  assert.deepEqual(G.waveVars(false), { '--neko-wave': 14, '--neko-wave-step': 0 })
  assert.deepEqual(G.waveVars(true), { '--neko-wave': 0, '--neko-wave-step': 2 })
  const crispIds = skins.filter((s) => s.crisp).map((s) => s.id)
  assert.deepEqual(crispIds, ['neko-retro'])
})

test('aceno: o Mascot desenha a patinha só durante o gesto (por cima do fone) e não acena com a patinha ocupada', () => {
  const src = fs.readFileSync(new URL('../../src/components/mascot.tsx', import.meta.url), 'utf8')
  assert.match(src, /gesture === 'wave' && <WavePaw/)
  assert.ok(src.indexOf("gesture === 'wave'") > src.indexOf('look.headphones &&'), 'depois do fone: fica por cima')
  assert.match(src, /hand: look\.mouse/)
  assert.match(src, /enabled: !animated && !ghost/, 'só onde há gesto (sem animação em loop)')
})
