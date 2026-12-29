// Avisos e tempo › Foco 25/5 (parte 2 de 4): a passagem foco → pausa → fim, o fim atrasado (o PC dormiu), o que fica guardado, o formato antigo, o que o launcher entende
// e o store. Sem React: o desenho está na cena foco.mjs
// Rodar (em notch2/ui): node --test tools/testes/foco-ciclo.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const MIN = 60_000
// localStorage de mentira, já com um foco no formato antigo: o store lê ao carregar
const oldEnd = Date.now() + 10 * MIN
const disk = new Map([['notch.focus', JSON.stringify({ end: oldEnd, minutes: 50 })]])
globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) }

const f = await import('../../src/lib/focus-cycle.ts')
const store = await import('../../src/lib/focus-store.ts')
const { SIZES } = await import('../../src/lib/notch-modes.ts')
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const saved = () => JSON.parse(disk.get(f.FOCUS_STORAGE_KEY) ?? 'null')
const NOW = new Date(2026, 11, 24, 14, 0, 0).getTime()

test('store: lê o formato antigo uma vez, grava no novo e apaga o velho', () => {
  assert.deepEqual(store.getFocus(), { phase: 'work', start: oldEnd - 50 * MIN, end: oldEnd, minutes: 50, breakMinutes: 5 })
  assert.deepEqual(saved(), store.getFocus())
  assert.equal(disk.has('notch.focus'), false)
})

test('ciclo: foco → pausa sozinha → fim; o próximo foco não começa sem clique', () => {
  const work = f.newFocus(25, 5, NOW)
  assert.equal(f.stepFocus(work, NOW + 25 * MIN - 1).state, work, 'a mesma referência enquanto não acaba')
  const one = f.stepFocus(work, NOW + 25 * MIN + 20)
  assert.equal(one.event, 'workDone')
  assert.deepEqual(one.state, { phase: 'break', start: NOW + 25 * MIN + 20, end: NOW + 30 * MIN + 20, minutes: 25, breakMinutes: 5 })
  assert.deepEqual(f.stepFocus(one.state, one.state.end), { state: null, event: 'breakDone' })
  assert.deepEqual(f.stepFocus(null, NOW), { state: null, event: null })
})

test('atraso: até 2 min depois do fim a pausa começa; passou disso (dormiu), só o aviso; a pausa vencida só acaba', () => {
  const work = f.newFocus(25, 5, NOW)
  assert.equal(f.stepFocus(work, work.end + 2 * MIN).event, 'workDone')
  assert.deepEqual(f.stepFocus(work, work.end + 2 * MIN + 1), { state: null, event: 'workLate' })
  assert.deepEqual(f.stepFocus({ ...work, phase: 'break' }, work.end + 3 * 60 * MIN), { state: null, event: 'breakDone' })
})

test('"+5 min": volta ao foco e guarda as durações do ciclo', () => {
  const more = f.extendFocus({ ...f.newFocus(50, 10, NOW), phase: 'work' }, 5, NOW + 51 * MIN)
  assert.deepEqual(more, { phase: 'work', start: NOW + 51 * MIN, end: NOW + 56 * MIN, minutes: 50, breakMinutes: 10 })
  assert.equal(f.stepFocus(more, more.end).state.end, more.end + 10 * MIN, 'a pausa continua a de 10')
})

test('guardado: estado torto não derruba nada; o que já acabou volta para o stepFocus decidir', () => {
  const good = f.newFocus(25, 5, NOW)
  const load = (v, old = null, now = NOW) => f.loadFocus(typeof v === 'string' || v === null ? v : JSON.stringify(v), old, now)
  assert.deepEqual(load(good), good)
  assert.deepEqual(load(good, null, NOW + 9 * 60 * MIN), good, 'vencido há horas: ainda lido, vira workLate')
  for (const bad of [null, '', '{', '[]', '7', 'null', { ...good, phase: 'x' }, { ...good, minutes: 4 }, { ...good, minutes: '25' }, { ...good, breakMinutes: 31 }, { ...good, end: null }, { ...good, end: good.start }, { ...good, start: 'x' }, { ...good, end: NOW + 5 * 60 * MIN }]) {
    assert.equal(load(bad), null, JSON.stringify(bad))
  }
  for (const old of ['{', '{}', '{"end":1}', '{"end":"x","minutes":25}', JSON.stringify({ end: NOW, minutes: 200 })]) assert.equal(load(null, old), null, old)
})

test('minutos de fora: inteiro na faixa, senão o padrão', () => {
  assert.deepEqual([5, 25, 120, 4, 121, 25.5, '25', null].map((v) => f.minutesOr(v, f.FOCUS_RANGE)), [5, 25, 120, 25, 25, 25, 25, 25])
  assert.deepEqual([1, 30, 0, 31, undefined].map((v) => f.minutesOr(v, f.BREAK_RANGE)), [1, 30, 5, 5, 5])
})

test('relógio: confere no fim da fase e no máximo a cada volta', () => {
  const s = f.newFocus(25, 5, NOW)
  assert.equal(f.nextFocusCheck(s, NOW, MIN), MIN)
  assert.equal(f.nextFocusCheck(s, s.end - 500, MIN), 520)
  assert.equal(f.nextFocusCheck(s, s.end + 9 * MIN, MIN), 20)
  const hook = read('../../src/hooks/use-focus.ts')
  assert.match(hook, /LAP_MS = 60_000/)
  assert.match(hook, /message\.type === 'wake'/)
  assert.match(hook, /visibilitychange/)
})

test('textos: contagem, cartões e hora do fim atrasado', () => {
  assert.deepEqual([25 * MIN, 24 * MIN + 59_000, 9_400, 0, -5, 90 * MIN].map(f.countdownText), ['25:00', '24:59', '0:09', '0:00', '0:00', '1:30:00'])
  const ended = f.newFocus(25, 5, NOW - 20 * MIN) // acaba 14:05
  assert.equal(f.focusDoneText({ event: 'workDone', ended }, NOW), 'Pausa de 5 min começou')
  assert.equal(f.focusDoneText({ event: 'breakDone', ended }, NOW), 'A pausa acabou')
  assert.equal(f.focusDoneText({ event: 'workLate', ended }, NOW + 60 * MIN), 'Foco de 25 min acabou às 14:05')
  assert.equal(f.focusDoneText({ event: 'workLate', ended }, NOW + 24 * 60 * MIN), 'Foco de 25 min acabou ontem às 14:05')
  assert.equal(f.focusDoneText({ event: 'workLate', ended }, NOW + 72 * 60 * MIN), 'Foco de 25 min acabou em 24/12 às 14:05')
})

test('launcher: "> foco", "> foco 50", "> foco 50/10" e "> foco parar"', () => {
  const std = { minutes: 25, breakMinutes: 5 }
  const parse = (text, running = false) => f.parseFocus(text, std, running)
  assert.deepEqual([f.focusArgs('foco'), f.focusArgs(' Foco 50/10 '), f.focusArgs('focos'), f.focusArgs('timer 5m')], ['', '50/10', null, null])
  assert.deepEqual(parse(''), { ok: true, action: 'start', ...std })
  assert.deepEqual(parse('50'), { ok: true, action: 'start', minutes: 50, breakMinutes: 5 })
  for (const text of ['50/10', '50 / 10', '50m/10m', '50 min / 10 min']) assert.deepEqual(parse(text), { ok: true, action: 'start', minutes: 50, breakMinutes: 10 }, text)
  assert.deepEqual(parse('parar', true), { ok: true, action: 'stop' })
  assert.match(parse('parar').hint, /Nenhum foco/)
  for (const [text, hint] of [['4', /5 a 120/], ['121', /5 a 120/], ['25/0', /1 a 30/], ['25/31', /1 a 30/], ['abc', /foco 50\/10/], ['50/', /foco 50\/10/]]) {
    assert.equal(parse(text).ok, false, text)
    assert.match(parse(text).hint, hint, text)
  }
  assert.equal(f.focusPreview(parse('50/10'), NOW), 'Foco de 50 min até 14:50, depois pausa de 10 min')
  assert.equal(f.focusPreview(parse('parar', true), NOW), 'Parar o foco')
})

test('store: cada fase que acaba sai uma vez só; parar e "+5" avisam quem assina', () => {
  let calls = 0
  const off = store.subscribeFocus(() => calls++)
  store.startFocus(25, 5, NOW)
  assert.equal(store.advanceFocus(NOW + MIN), null)
  const done = store.advanceFocus(NOW + 25 * MIN)
  assert.deepEqual([done.event, done.ended.phase, store.getFocus().phase], ['workDone', 'work', 'break'])
  assert.equal(store.advanceFocus(NOW + 25 * MIN), null, 'o mesmo fim não sai duas vezes')
  store.moreFocus(done.ended, 5, NOW + 26 * MIN)
  assert.deepEqual([store.getFocus().phase, store.getFocus().end], ['work', NOW + 31 * MIN])
  assert.equal(calls, 3)
  assert.deepEqual(saved(), store.getFocus())
  store.stopFocus()
  store.stopFocus()
  assert.equal(calls, 4, 'parar parado não avisa')
  assert.equal(disk.has(f.FOCUS_STORAGE_KEY), false)
  off()
})

test('notch.tsx: sem som no fim atrasado, sino no Modo Jogo e no atrasado, contagem à mostra com foco ou timer', () => {
  const notch = read('../../src/components/notch.tsx')
  assert.match(notch, /if \(done\.event !== 'workLate'\) \{\s*setQuietInputs\(\{ focus: false \}\)/)
  assert.match(notch, /done\.event === 'workLate' \|\| quietNow\(\)\.reasons\.includes\('game'\)\) pushNotice\(/)
  assert.match(notch, /focusRunning: focus !== null \|\| reminders\.timer/)
  assert.match(notch, /moreFocus\(focusCard\.ended, FOCUS_MORE_MIN\)/)
  assert.match(notch, /startFocus\(focusCard\.ended\.minutes, focusCard\.ended\.breakMinutes, undefined, focusCard\.ended\.task\)/, '"Começar foco" mantém a tarefa')
  const peek = read('../../src/components/focus-peek.tsx')
  for (const label of ['+5 min de foco', 'Começar foco', 'Parar']) assert.ok(peek.includes(`label="${label}"`), label)
  assert.equal(SIZES.focus.h, 54)
})

test('pílula e dock: só as contagens têm relógio de segundo, largura estável e sem animação; em "Os dois" ficam só no notch', () => {
  const pill = read('../../src/components/closed-pill.tsx')
  const part = pill.slice(pill.indexOf('export function FocusCountdown'))
  assert.equal((part.match(/useClock\(1000\)/g) ?? []).length, 2)
  assert.equal((part.match(/tabular-nums/g) ?? []).length, 2)
  assert.doesNotMatch(part, /animate|keyframes|transition/)
  assert.doesNotMatch(part, /next\.text/, 'o texto do timer não aparece na pílula')
  assert.match(read('../../src/components/dock-bar.tsx'), /id === 'fps' && !noFixed && <TimerCountdown \/>/)
})

test('mensagem do Foco do Windows: só no PC', () => {
  assert.match(read('../../src/lib/remote.ts'), /windowsFocus: 'skip'/)
})
