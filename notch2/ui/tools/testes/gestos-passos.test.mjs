// Gestos do Neko em passos (lib/step-animation.ts): pausa só as animações neko-*, anda pelo relógio, chega ao fim e para
import test from 'node:test'
import assert from 'node:assert/strict'
import { GESTURE_STEP_MS, playStepped } from '../../src/lib/step-animation.ts'

const animation = (animationName, endTime) => ({
  animationName, currentTime: 7, paused: false,
  effect: { getComputedTiming: () => ({ endTime }) },
  pause() { this.paused = true },
})
function fakeClock() {
  const clock = {
    time: 1000, timers: new Map(), next: 1,
    now: () => clock.time,
    every: (fn, ms) => { clock.timers.set(clock.next, { fn, ms }); return clock.next++ },
    stop: (id) => { clock.timers.delete(id) },
    go: (ms) => { clock.time += ms; for (const { fn } of [...clock.timers.values()]) fn() },
  }
  return clock
}
const root = (...list) => ({ getAnimations: (options) => (assert.deepEqual(options, { subtree: true }), list) })

test('pausa só as neko-* com fim e avança pelo tempo do relógio', () => {
  const look = animation('neko-look', 900)
  const other = animation('mascot-float', 900)
  const loop = animation('neko-loop', Infinity)
  const transition = { ...animation(undefined, 900) }
  const clock = fakeClock()
  playStepped(root(look, other, loop, transition), GESTURE_STEP_MS, clock)
  assert.deepEqual([look.paused, other.paused, loop.paused, transition.paused], [true, false, false, false])
  assert.equal(look.currentTime, 0)
  assert.equal([...clock.timers.values()][0].ms, GESTURE_STEP_MS)
  clock.go(33)
  assert.equal(look.currentTime, 33)
  clock.go(400) // passo atrasado: o gesto não estica
  assert.equal(look.currentTime, 433)
  assert.equal(other.currentTime, 7)
})

test('os "Z" do cochilo (atrasos diferentes) terminam cada um no seu fim, e o temporizador para no último', () => {
  const zs = [animation('neko-snooze', 600), animation('neko-snooze', 750), animation('neko-snooze', 900)]
  const clock = fakeClock()
  playStepped(root(...zs), 33, clock)
  clock.go(700)
  assert.deepEqual(zs.map((z) => z.currentTime), [600, 700, 700])
  assert.equal(clock.timers.size, 1)
  clock.go(300)
  assert.deepEqual(zs.map((z) => z.currentTime), [600, 750, 900])
  assert.equal(clock.timers.size, 0)
})

test('parar no meio (troca de gesto) não deixa temporizador, e parar de novo não faz nada', () => {
  const clock = fakeClock()
  const stop = playStepped(root(animation('neko-hop', 700)), 33, clock)
  stop()
  stop()
  assert.equal(clock.timers.size, 0)
})

test('sem getAnimations, ou sem animação do Neko, nenhum temporizador', () => {
  const clock = fakeClock()
  playStepped({}, 33, clock)()
  playStepped(root(animation('mascot-hop', 700)), 33, clock)()
  assert.equal(clock.next, 1)
})
