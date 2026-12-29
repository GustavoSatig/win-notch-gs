// Notch › Lista de hoje, parte 3 (hábitos com sequência): dias previstos, sequência, marcar e desmarcar, "fiz ontem", textos, contador, conversão de tarefa,
// o store (tarefas e hábitos gravados juntos, uma gravação por vez, limites), o comando da busca e a privacidade. Sem React: o desenho está na cena habitos.mjs
// Rodar (em notch2/ui): node --test tools/testes/habitos.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

globalThis.window = globalThis.window ?? {}
const tasks = await import('../../src/lib/tasks.ts')
const habits = await import('../../src/lib/habits.ts')
const { createTasksStore } = await import('../../src/lib/tasks-store.ts')
const launcher = await import('../../src/lib/launcher.ts')

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const ID_A = '9f2c41d07be8a635'
const ID_B = '0123456789abcdef'
const ID_C = 'aaaaaaaaaaaaaaaa'
const ID_D = 'bbbbbbbbbbbbbbbb'
const ID_E = 'cccccccccccccccc'

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime() // hora local
// 2026-12-29 é terça. Segunda 28, domingo 27, sábado 26, sexta 25, quinta 24, quarta 23
const MON_FRI = 62
const WED = 8
const SAT = 64
const habit = (over = {}) => ({ id: ID_D, text: 'beber água', days: 127, last: '', streak: 0, prevLast: '', prevStreak: 0, ...over })
const task = (id, text, day, doneDay = '') => ({ id, text, day, time: '', alertAt: 0, doneDay })

// ---------- dias previstos ----------

test('weekdayOf, isDue e prevDue: todo dia, seg a sex e só quarta; virada de ano e ano bissexto', () => {
  assert.equal(habits.weekdayOf('2026-12-29'), 2) // terça
  assert.equal(habits.weekdayOf('2026-12-27'), 0) // domingo
  assert.equal(habits.weekdayOf('2028-02-29'), 2) // bissexto: terça
  const daily = habit()
  assert.equal(habits.prevDue(daily, '2026-12-29'), '2026-12-28')
  assert.equal(habits.prevDue(daily, '2028-03-01'), '2028-02-29')
  assert.equal(habits.prevDue(daily, '2027-01-01'), '2026-12-31')
  const weekdays = habit({ days: MON_FRI })
  assert.equal(habits.isDue(weekdays, '2026-12-28'), true)
  assert.equal(habits.isDue(weekdays, '2026-12-27'), false)
  assert.equal(habits.prevDue(weekdays, '2026-12-28'), '2026-12-25', 'a segunda olha para a sexta')
  assert.equal(habits.prevDue(weekdays, '2026-12-26'), '2026-12-25', 'o sábado também')
  const wed = habit({ days: WED })
  assert.equal(habits.prevDue(wed, '2026-12-23'), '2026-12-16', 'a quarta olha para a quarta anterior, nunca para si mesma')
  assert.equal(habits.prevDue(wed, '2026-12-29'), '2026-12-23')
})

// ---------- sequência ----------

test('streakNow: todo dia. Marcado hoje e ontem valem; um dia previsto sem marca quebra, com o PC ligado ou desligado (1, 2 e 10 dias)', () => {
  const today = '2026-12-29'
  assert.equal(habits.streakNow(habit(), today), 0, 'sem marca')
  assert.equal(habits.streakNow(habit({ last: today, streak: 5 }), today), 5, 'marcado hoje')
  assert.equal(habits.streakNow(habit({ last: '2026-12-28', streak: 5 }), today), 5, 'marcado ontem: hoje ainda dá tempo')
  assert.equal(habits.streakNow(habit({ last: '2026-12-27', streak: 5 }), today), 0, 'ontem ficou sem marca: quebrou (PC desligado 1 dia)')
  assert.equal(habits.streakNow(habit({ last: '2026-12-26', streak: 5 }), today), 0, 'PC desligado 2 dias')
  assert.equal(habits.streakNow(habit({ last: '2026-12-19', streak: 5 }), today), 0, 'PC desligado 10 dias')
})

test('streakNow: seg a sex. Fim de semana não quebra; um dia útil sem marca quebra', () => {
  const weekdays = { days: MON_FRI, streak: 7 }
  assert.equal(habits.streakNow(habit({ ...weekdays, last: '2026-12-25' }), '2026-12-26'), 7, 'sábado, marcado na sexta')
  assert.equal(habits.streakNow(habit({ ...weekdays, last: '2026-12-25' }), '2026-12-27'), 7, 'domingo')
  assert.equal(habits.streakNow(habit({ ...weekdays, last: '2026-12-25' }), '2026-12-28'), 7, 'segunda: a sexta foi o último dia previsto, hoje ainda dá tempo')
  assert.equal(habits.streakNow(habit({ ...weekdays, last: '2026-12-25' }), '2026-12-29'), 0, 'terça: a segunda ficou sem marca')
  assert.equal(habits.streakNow(habit({ ...weekdays, last: '2026-12-24' }), '2026-12-26'), 0, 'sábado: a sexta ficou sem marca')
})

test('streakNow: só quarta. Dura a semana toda e quebra se a quarta passar sem marca', () => {
  const wed = { days: WED, streak: 3, last: '2026-12-16' }
  assert.equal(habits.streakNow(habit(wed), '2026-12-22'), 3, 'terça seguinte à quarta marcada')
  assert.equal(habits.streakNow(habit(wed), '2026-12-23'), 3, 'a quarta de hoje ainda dá tempo')
  assert.equal(habits.streakNow(habit(wed), '2026-12-24'), 0, 'a quarta passou sem marca')
})

test('streakNow: relógio que voltou (marca no futuro) conta como marcado hoje; mudar os dias não zera a sequência', () => {
  assert.equal(habits.streakNow(habit({ last: '2026-12-30', streak: 4 }), '2026-12-29'), 4)
  assert.equal(habits.isDoneToday(habit({ last: '2026-12-30' }), '2026-12-29'), true)
  assert.equal(habits.isDoneToday(habit({ last: '' }), '2026-12-29'), false)
  const before = habit({ last: '2026-12-26', streak: 5 }) // sábado, todo dia
  assert.equal(habits.streakNow(before, '2026-12-28'), 0, 'todo dia: o domingo ficou sem marca')
  assert.equal(habits.streakNow({ ...before, days: MON_FRI }, '2026-12-28'), 5, 'seg a sex: a conta usa a máscara de agora')
})

// ---------- marcar e desmarcar ----------

test('markHabit soma 1 quando o último dia previsto está marcado e recomeça em 1 quando não; guarda o estado anterior', () => {
  const marked = habits.markHabit(habit({ last: '2026-12-28', streak: 5, prevLast: '2026-12-27', prevStreak: 4 }), '2026-12-29')
  assert.deepEqual(marked, habit({ last: '2026-12-29', streak: 6, prevLast: '2026-12-28', prevStreak: 5 }))
  assert.equal(habits.markHabit(habit({ last: '2026-12-26', streak: 5 }), '2026-12-29').streak, 1, 'quebrou: recomeça em 1')
  assert.equal(habits.markHabit(habit(), '2026-12-29').streak, 1, 'primeira vez')
  assert.equal(habits.markHabit(habit({ days: MON_FRI, last: '2026-12-25', streak: 7 }), '2026-12-28').streak, 8, 'a segunda soma à sexta')
  const done = habit({ last: '2026-12-29', streak: 6 })
  assert.equal(habits.markHabit(done, '2026-12-29'), done, 'já marcado: nada muda')
})

test('unmarkHabit volta ao estado de antes da marca de hoje e só vale para hoje', () => {
  const start = habit({ last: '2026-12-28', streak: 5, prevLast: '2026-12-27', prevStreak: 4 })
  const marked = habits.markHabit(start, '2026-12-29')
  const back = habits.unmarkHabit(marked, '2026-12-29')
  assert.equal(back.last, '2026-12-28')
  assert.equal(back.streak, 5)
  assert.equal(habits.streakNow(back, '2026-12-29'), 5)
  assert.equal(habits.unmarkHabit(start, '2026-12-29'), start, 'a marca de ontem não se desfaz hoje')
  const first = habits.unmarkHabit(habits.markHabit(habit(), '2026-12-29'), '2026-12-29')
  assert.deepEqual([first.last, first.streak], ['', 0])
})

// ---------- "fiz ontem" ----------

test('lateDay: todo dia, um dia perdido com sequência viva mostra "fiz ontem"; clicar salva a sequência e marcar hoje some com ele', () => {
  const today = '2026-12-29'
  const h = habit({ last: '2026-12-27', streak: 5 })
  const late = habits.lateDay(h, today)
  assert.deepEqual(late, { day: '2026-12-28', label: 'ontem' })
  assert.equal(habits.lateText(late), 'fiz ontem')
  const saved = habits.markHabit(h, late.day)
  assert.deepEqual([saved.last, saved.streak], ['2026-12-28', 6])
  assert.equal(habits.streakNow(saved, today), 6, 'a sequência voltou a valer')
  assert.equal(habits.lateDay(saved, today), null, 'nada mais ficou sem marca')
  const todayMarked = habits.markHabit(saved, today)
  assert.equal(todayMarked.streak, 7)
  assert.equal(habits.lateDay(todayMarked, today), null)
  assert.equal(habits.lateDay(habits.markHabit(h, today), today), null, 'marcar hoje (sem o de ontem) tira o botão')
})

test('lateDay: dois dias perdidos, sequência zerada ou PC desligado há 10 dias não oferecem nada', () => {
  const today = '2026-12-29'
  assert.equal(habits.lateDay(habit({ last: '2026-12-26', streak: 5 }), today), null, 'dois dias seguidos sem marca')
  assert.equal(habits.lateDay(habit({ last: '2026-12-19', streak: 5 }), today), null)
  assert.equal(habits.lateDay(habit({ last: '2026-12-27', streak: 0 }), today), null, 'sem sequência para salvar')
  assert.equal(habits.lateDay(habit(), today), null)
  assert.equal(habits.lateDay(habit({ last: '2026-12-28', streak: 5 }), today), null, 'ontem marcado: nada perdido')
})

test('lateDay: seg a sex mostra "fiz sexta" na segunda, no máximo 3 dias para trás; só quarta mostra "fiz quarta"', () => {
  const weekdays = { days: MON_FRI, streak: 7 }
  assert.deepEqual(habits.lateDay(habit({ ...weekdays, last: '2026-12-24' }), '2026-12-28'), { day: '2026-12-25', label: 'sexta' })
  assert.equal(habits.lateText(habits.lateDay(habit({ ...weekdays, last: '2026-12-24' }), '2026-12-28')), 'fiz sexta')
  assert.equal(habits.lateDay(habit({ ...weekdays, last: '2026-12-23' }), '2026-12-28'), null, 'quinta e sexta sem marca')
  assert.deepEqual(habits.lateDay(habit({ ...weekdays, last: '2026-12-25' }), '2026-12-29'), { day: '2026-12-28', label: 'ontem' }, 'terça com a segunda perdida')
  const wed = habit({ days: WED, streak: 3, last: '2026-12-16' })
  assert.deepEqual(habits.lateDay(wed, '2026-12-24'), { day: '2026-12-23', label: 'ontem' })
  assert.deepEqual(habits.lateDay(wed, '2026-12-26'), { day: '2026-12-23', label: 'quarta' }, 'sábado: 3 dias depois')
  assert.equal(habits.lateDay(wed, '2026-12-27'), null, '4 dias depois já não alcança')
  const sat = habit({ days: SAT, streak: 2, last: '2026-12-19' })
  assert.equal(habits.lateDay(sat, '2026-12-28')?.label, 'sábado')
})

// ---------- textos ----------

test('streakText: "1 dia", "5 dias seguidos"; se não for todo dia, "vezes seguidas"; zero, nada', () => {
  const today = '2026-12-29'
  assert.equal(habits.streakText(habit({ last: today, streak: 1 }), today), '1 dia')
  assert.equal(habits.streakText(habit({ last: today, streak: 5 }), today), '5 dias seguidos')
  assert.equal(habits.streakText(habit({ days: MON_FRI, last: today, streak: 5 }), today), '5 vezes seguidas')
  assert.equal(habits.streakText(habit({ days: MON_FRI, last: today, streak: 1 }), today), '1 vez')
  assert.equal(habits.streakText(habit(), today), '')
  assert.equal(habits.streakText(habit({ last: '2026-12-20', streak: 9 }), today), '', 'quebrada: nada')
})

test('daysText: todo dia, seg a sex, dias soltos e a semana começando na segunda', () => {
  assert.equal(habits.daysText(127), 'todo dia')
  assert.equal(habits.daysText(MON_FRI), 'seg a sex')
  assert.equal(habits.daysText(WED), 'qua')
  assert.equal(habits.daysText(4 | 16), 'ter, qui')
  assert.equal(habits.daysText(64 | 1), 'sáb, dom')
  assert.equal(habits.daysText(2 | 4 | 8 | 32), 'seg a qua, sex')
  assert.equal(habits.daysText(2 | 64 | 1), 'seg, sáb, dom')
  assert.equal(habits.daysText(2 | 4), 'seg, ter', 'dois dias seguidos não viram "a"')
})

test('toggleDay liga e desliga um dia e nunca deixa a máscara sem nenhum', () => {
  assert.equal(habits.toggleDay(127, 0), 126)
  assert.equal(habits.toggleDay(126, 0), 127)
  assert.equal(habits.toggleDay(WED, 3), WED, 'o último dia ligado não desliga')
  assert.equal(habits.toggleDay(WED, 5), WED | 32)
  assert.deepEqual(habits.DAY_INITIALS, ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'])
})

// ---------- ordem, contador e conversão ----------

test('sortHabits: os de hoje primeiro, os outros depois, cada grupo na ordem da lista', () => {
  const list = [habit({ id: ID_A, days: 64 | 1 }), habit({ id: ID_B }), habit({ id: ID_C, days: WED }), habit({ id: ID_D, days: MON_FRI })]
  assert.deepEqual(habits.sortHabits(list, '2026-12-29').map((h) => h.id), [ID_B, ID_D, ID_A, ID_C]) // terça: todo dia e seg a sex
})

test('listCount: tarefas à vista mais hábitos previstos hoje; hábito de outro dia não conta; o mesmo número no cartão e na tela', () => {
  const today = '2026-12-29'
  const list = [task(ID_A, 'a', today), task(ID_B, 'b', today, today), task(ID_E, 'velha feita', '2026-12-20', '2026-12-28')]
  const hs = [habit({ id: ID_C, last: today, streak: 1 }), habit({ id: ID_D }), habit({ id: ID_A.replace('9', '1'), days: SAT })]
  assert.deepEqual(habits.listCount(list, hs, today), { done: 2, total: 4 })
  assert.deepEqual(habits.listCount([], [], today), { done: 0, total: 0 })
  assert.deepEqual(habits.listCount(list, [], today), tasks.dayCount(list, today), 'sem hábitos é a conta das tarefas')
  assert.deepEqual(habits.listCount([], [habit({ days: SAT, last: today, streak: 1 })], today), { done: 0, total: 0 }, 'marcado mas não previsto hoje: fora')
  const card = read('../../src/components/panel-view.tsx')
  const view = read('../../src/components/tasks-view.tsx')
  assert.match(card, /listCount\(tasks\.tasks, tasks\.habits, dayKey\(now\)\)/, 'o cartão usa a mesma conta')
  assert.match(view, /listCount\(tasks\.tasks, tasks\.habits, today\)/, 'a tela usa a mesma conta')
})

test('habitFromTask: todo dia, sem horário; feita hoje nasce marcada com 1; mantém o id', () => {
  const today = '2026-12-29'
  assert.deepEqual(habits.habitFromTask({ id: ID_A, text: 'beber água', doneDay: '' }, today), habit({ id: ID_A }))
  assert.deepEqual(habits.habitFromTask({ id: ID_A, text: 'beber água', doneDay: today }, today), habit({ id: ID_A, last: today, streak: 1 }))
  assert.equal(habits.habitFromTask({ id: ID_A, text: 'x', doneDay: '2026-12-20' }, today).last, '', 'feita há dias: nasce sem marca')
  assert.ok(!('time' in habits.habitFromTask({ id: ID_A, text: 'x', doneDay: '' }, today)))
})

// ---------- a busca ----------

test('habitArgs: "habito x" e "hábito x" casam; "habitos", "habito" sozinho e outro começo não', () => {
  assert.equal(habits.habitArgs('habito beber água'), 'beber água')
  assert.equal(habits.habitArgs('hábito beber água'), 'beber água')
  assert.equal(habits.habitArgs('Hábito  ler 10 páginas '), 'ler 10 páginas')
  assert.equal(habits.habitArgs('habitos x'), null)
  assert.equal(habits.habitArgs('habito'), null, 'sem texto depois: os comandos continuam na lista')
  assert.equal(habits.habitArgs('habito '), null)
  assert.equal(habits.habitArgs('tarefa x'), null)
  assert.equal(habits.habitArgs(''), null)
  assert.deepEqual(habits.habitRowText('  beber   água '), { text: 'beber água', tooLong: false })
  assert.equal(habits.habitRowText('a'.repeat(121)).tooLong, true)
  assert.equal(habits.habitRowText('a'.repeat(120)).tooLong, false)
  assert.equal(habits.habitFailureText('full'), 'Já são 20 hábitos: apague algum')
  assert.equal(habits.habitFailureText('long'), 'Passou de 120 letras')
  assert.equal(habits.habitFailureText('io'), 'Não deu para guardar. Tente de novo')
})

test('comando "Hábito…": só com a capacidade e só com ">"; antes dos system.*; ">habito" acha; "tarefa" ainda acha "Tarefa…"', () => {
  const base = { modules: {}, game: false, layout: 'notch', powerAvailable: true, muted: false }
  const caps = (on) => ({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: on ? { tasks: true } : {} })
  assert.ok(!launcher.availableCommands({ ...base, caps: caps(false) }).some((c) => c.id === 'habit.new'))
  assert.ok(launcher.availableCommands({ ...base, caps: caps(true) }).some((c) => c.id === 'habit.new'))
  const ctx = { ...base, caps: caps(true) }
  assert.ok(launcher.searchCommands(ctx, 'habito').some((c) => c.id === 'habit.new'), 'com o ">"')
  assert.ok(launcher.searchCommands(ctx, 'hábito').some((c) => c.id === 'habit.new'), 'com acento')
  assert.ok(!launcher.suggestCommands(ctx, 'habito').some((c) => c.id === 'habit.new'), '"Hábito…" só com o ">"')
  assert.ok(launcher.searchCommands(ctx, 'tarefa').some((c) => c.id === 'task.new'))
  const ids = launcher.LAUNCHER_COMMANDS.map((c) => c.id)
  assert.ok(ids.indexOf('habit.new') < ids.indexOf('system.sleep'))
  const cmd = launcher.LAUNCHER_COMMANDS.find((c) => c.id === 'habit.new')
  assert.equal(cmd.prefixOnly, true)
  assert.equal(cmd.needs, 'tasks')
  assert.ok(launcher.LAUNCHER_COMMANDS.find((c) => c.id === 'tasks.open').keywords.includes('habitos'))
})

// ---------- o store ----------

function setup(ids = [ID_A, ID_B, ID_C, ID_D], startAt = at(2026, 12, 29, 10)) {
  let time = startAt
  let seq = 0
  const timers = new Map()
  const sent = []
  const queue = [...ids]
  const store = createTasksStore({
    send: (m) => sent.push(m),
    now: () => time,
    after: (fn, ms) => {
      const handle = ++seq
      timers.set(handle, { at: time + ms, fn })
      return handle
    },
    cancel: (handle) => void timers.delete(handle),
    newId: () => queue.shift() ?? tasks.newTaskId(),
  })
  const advance = (ms) => {
    const end = time + ms
    for (;;) {
      const next = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0]
      if (!next) break
      timers.delete(next[0])
      time = Math.max(time, next[1].at)
      next[1].fn()
    }
    time = end
  }
  const saves = () => sent.filter((m) => m.type === 'tasksSave')
  const lastSave = () => saves()[saves().length - 1]
  const reply = (message, over = {}) => store.onHostMessage({ type: 'tasksResult', seq: message.seq, ok: true, reason: '', ...over })
  const hostList = (list, hs = [], ok = true) => store.onHostMessage({ type: 'tasks', ok, tasks: list, habits: hs })
  const snap = () => store.getSnapshot()
  return { store, sent, saves, lastSave, advance, reply, hostList, snap, setTime: (v) => (time = v), now: () => time }
}

test('store: sem lista carregada nenhuma ação de hábito grava', () => {
  const t = setup()
  assert.deepEqual(t.store.addHabit('beber água'), { ok: false, reason: 'notReady' })
  assert.equal(t.store.toggleHabit(ID_D), false)
  assert.equal(t.store.lateHabit(ID_D), false)
  assert.equal(t.store.editHabit(ID_D, { days: 62 }), false)
  assert.equal(t.store.removeHabit(ID_D), false)
  assert.deepEqual(t.store.toHabit(ID_A), { ok: false })
  assert.equal(t.saves().length, 0)
  t.hostList([], [], false) // arquivo preso
  assert.equal(t.store.addHabit('x').ok, false)
  assert.equal(t.saves().length, 0)
  let result = null
  t.store.quickAddHabit(ID_A, 'beber água', (r) => (result = r))
  assert.deepEqual(result, { ok: false, reason: 'io' })
  assert.equal(t.saves().length, 0)
})

test('store: marcar e desmarcar o hábito de hoje gravam na hora, as duas listas juntas, e voltam ao que era', () => {
  const t = setup()
  const list = [task(ID_A, 'tarefa', '2026-12-29')]
  const h = habit({ last: '2026-12-28', streak: 5, prevLast: '2026-12-27', prevStreak: 4 })
  t.hostList(list, [h])
  assert.equal(t.store.toggleHabit(ID_D), true)
  assert.equal(t.saves().length, 1, 'na hora')
  assert.deepEqual(t.lastSave().tasks, list, 'as tarefas seguem como estavam')
  assert.deepEqual(t.lastSave().habits, [habit({ last: '2026-12-29', streak: 6, prevLast: '2026-12-28', prevStreak: 5 })])
  t.reply(t.lastSave())
  assert.equal(t.store.toggleHabit(ID_D), true)
  assert.deepEqual(t.lastSave().habits[0], habit({ last: '2026-12-28', streak: 5 }), 'volta à sequência de antes')
  assert.deepEqual(t.lastSave().tasks, list)
})

test('store: ação numa tarefa nunca perde os hábitos, e ação num hábito nunca perde as tarefas (mesmo com gravação no ar)', () => {
  const t = setup()
  const list = [task(ID_A, 'a', '2026-12-29'), task(ID_B, 'b', '2026-12-29')]
  t.hostList(list, [habit()])
  t.store.toggleHabit(ID_D) // 1ª gravação no ar
  t.store.toggle(ID_A) // muda no meio: vai na seguinte
  t.store.edit(ID_B, 'b editada')
  assert.equal(t.saves().length, 1, 'uma gravação por vez')
  t.reply(t.lastSave())
  assert.equal(t.saves().length, 2)
  const second = t.lastSave()
  assert.equal(second.habits[0].last, '2026-12-29', 'o hábito marcado continua marcado')
  assert.equal(second.tasks[0].doneDay, '2026-12-29')
  assert.equal(second.tasks[1].text, 'b editada')
  t.reply(second)
  t.store.remove(ID_A)
  assert.deepEqual(t.lastSave().habits, second.habits, 'apagar tarefa não mexe nos hábitos')
  t.reply(t.lastSave())
  t.store.removeHabit(ID_D)
  assert.deepEqual(t.lastSave().tasks.map((x) => x.id), [ID_B], 'apagar hábito não mexe nas tarefas')
  assert.deepEqual(t.lastSave().habits, [])
})

test('store: a lista do host que chega com mudança de hábito pendente não a desfaz', () => {
  const t = setup()
  t.hostList([], [habit()])
  t.store.toggleHabit(ID_D)
  t.hostList([], [habit()]) // resposta atrasada de um pedido antigo
  assert.equal(t.snap().habits[0].last, '2026-12-29')
  assert.equal(t.saves().length, 1)
})

test('store: virada do dia é conta: ontem marcado ainda soma hoje; dia depois do PC desligado quebra; hábito que não é de hoje não marca', () => {
  const t = setup([ID_A], at(2026, 12, 29, 23, 59))
  t.hostList([], [habit({ last: '2026-12-29', streak: 5 }), habit({ id: ID_B, days: SAT }), habit({ id: ID_C, days: MON_FRI, last: '2026-12-25', streak: 7 })])
  assert.equal(habits.isDoneToday(t.snap().habits[0], tasks.dayKey(t.now())), true)
  t.setTime(at(2026, 12, 30, 0, 1)) // passou da meia-noite
  assert.equal(habits.isDoneToday(t.snap().habits[0], tasks.dayKey(t.now())), false, 'amanhã começa desmarcado, sem evento')
  assert.equal(habits.streakNow(t.snap().habits[0], tasks.dayKey(t.now())), 5, 'e a sequência ainda vale')
  assert.equal(t.store.toggleHabit(ID_D), true)
  assert.equal(t.lastSave().habits[0].streak, 6)
  t.reply(t.lastSave())
  assert.equal(t.store.toggleHabit(ID_B), false, 'quarta-feira 30 não é sábado: não marca')
  assert.equal(t.saves().length, 1)
  t.setTime(at(2027, 1, 2, 9, 0)) // sábado, 3 dias depois (PC desligado)
  assert.equal(t.store.toggleHabit(ID_B), true, 'hábito de sábado marca no sábado')
  assert.equal(habits.streakNow(t.snap().habits[0], tasks.dayKey(t.now())), 0, 'o hábito de todo dia quebrou')
  assert.equal(t.snap().habits[2].streak, 7)
  assert.equal(habits.streakNow(t.snap().habits[2], tasks.dayKey(t.now())), 0, 'seg a sex: as marcas de segunda a quinta faltaram')
})

test('store.lateHabit: marca o dia que ficou sem marca e salva a sequência; segundo clique não faz nada', () => {
  const t = setup()
  t.hostList([], [habit({ last: '2026-12-27', streak: 5 })])
  assert.equal(t.store.lateHabit(ID_D), true)
  assert.deepEqual([t.lastSave().habits[0].last, t.lastSave().habits[0].streak], ['2026-12-28', 6])
  t.reply(t.lastSave())
  assert.equal(t.store.lateHabit(ID_D), false, 'já salvo')
  assert.equal(t.store.toggleHabit(ID_D), true)
  assert.equal(t.lastSave().habits[0].streak, 7)
  t.reply(t.lastSave())
  const broken = setup()
  broken.hostList([], [habit({ last: '2026-12-26', streak: 5 })])
  assert.equal(broken.store.lateHabit(ID_D), false, 'dois dias perdidos: não oferece')
  assert.equal(broken.saves().length, 0)
})

test('store.editHabit: troca texto e dias sem zerar a sequência; texto vazio ou dias inválidos não mudam nada', () => {
  const t = setup()
  t.hostList([], [habit({ last: '2026-12-28', streak: 5 })])
  assert.equal(t.store.editHabit(ID_D, { text: '  tomar   água  ', days: MON_FRI }), true)
  assert.deepEqual(t.lastSave().habits[0], habit({ text: 'tomar água', days: MON_FRI, last: '2026-12-28', streak: 5 }))
  t.reply(t.lastSave())
  assert.equal(t.store.editHabit(ID_D, { text: 'tomar água', days: MON_FRI }), false, 'igual: sem gravação')
  assert.equal(t.store.editHabit(ID_D, { days: 0 }), false)
  assert.equal(t.store.editHabit(ID_D, { days: 128 }), false)
  assert.equal(t.store.editHabit(ID_D, { days: 1.5 }), false)
  assert.equal(t.store.editHabit(ID_D, { text: '   ' }), false, 'vazio volta ao anterior')
  assert.equal(t.store.editHabit(ID_D, { text: 'a'.repeat(121) }), false)
  assert.equal(t.store.editHabit(ID_D, {}), false)
  assert.equal(t.saves().length, 1)
  assert.equal(t.store.editHabit(ID_D, { text: '   ', days: WED }), true, 'texto vazio não impede os dias')
  assert.deepEqual([t.lastSave().habits[0].text, t.lastSave().habits[0].days], ['tomar água', WED])
  assert.equal(t.store.editHabit(ID_A, { days: WED }), false, 'id que não existe')
})

test('store.addHabit: cria no fim, todo dia, texto limpo e sem horário; 20 hábitos é o limite; vazio e 121 letras recusam', () => {
  const t = setup([ID_A, ID_B, ID_C])
  t.hostList([task(ID_D, 'tarefa', '2026-12-29')], [])
  assert.deepEqual(t.store.addHabit('  14:30   beber   água '), { ok: true, id: ID_A })
  assert.deepEqual(t.lastSave().habits, [habit({ id: ID_A, text: '14:30 beber água' })], 'a hora fica no texto: hábito não tem horário')
  assert.equal(t.lastSave().tasks.length, 1)
  assert.deepEqual(t.store.addHabit('   '), { ok: false, reason: 'empty' })
  assert.deepEqual(t.store.addHabit('a'.repeat(121)), { ok: false, reason: 'long' })
  const full = setup()
  full.hostList([], Array.from({ length: 20 }, (_, i) => habit({ id: i.toString(16).padStart(16, '0') })))
  assert.deepEqual(full.store.addHabit('x'), { ok: false, reason: 'full' })
  assert.equal(full.saves().length, 0, 'lista cheia recusa e nunca joga fora')
  assert.equal(full.snap().habits.length, 20)
})

test('store.toHabit: a tarefa vira hábito todo dia, sem horário, na mesma gravação; feita hoje nasce marcada; com 20 recusa e a tarefa fica', () => {
  const t = setup()
  const withTime = { ...task(ID_A, 'beber água', '2026-12-29'), time: '14:30', alertAt: at(2026, 12, 29, 14, 30) }
  const doneToday = task(ID_B, 'alongar', '2026-12-29', '2026-12-29')
  t.hostList([withTime, doneToday, task(ID_C, 'fica', '2026-12-29')], [habit()])
  const made = t.store.toHabit(ID_A)
  assert.deepEqual(made, { ok: true, habit: habit({ id: ID_A, text: 'beber água' }) })
  assert.equal(t.saves().length, 1)
  assert.deepEqual(t.lastSave().tasks.map((x) => x.id), [ID_B, ID_C], 'a tarefa saiu')
  assert.deepEqual(t.lastSave().habits.map((x) => x.id), [ID_D, ID_A], 'e entrou no fim dos hábitos')
  const ids = [...t.lastSave().tasks, ...t.lastSave().habits].map((x) => x.id)
  assert.equal(new Set(ids).size, ids.length, 'id único entre tarefas e hábitos')
  t.reply(t.lastSave())
  const second = t.store.toHabit(ID_B)
  assert.equal(second.ok, true)
  assert.deepEqual([second.habit.last, second.habit.streak], ['2026-12-29', 1])
  t.reply(t.lastSave())
  assert.deepEqual(t.store.toHabit(ID_A), { ok: false }, 'já é hábito: não é tarefa')

  const full = setup()
  full.hostList([task(ID_A, 'quer virar', '2026-12-29')], Array.from({ length: 20 }, (_, i) => habit({ id: (i + 1).toString(16).padStart(16, '0') })))
  assert.deepEqual(full.store.toHabit(ID_A), { ok: false })
  assert.equal(full.saves().length, 0)
  assert.equal(full.snap().tasks.length, 1, 'a tarefa fica')
})

test('store.quickAddHabit: grava e avisa ok quando o host confirma; Enter repetido com o mesmo id não duplica; cheio recusa', () => {
  const t = setup()
  t.hostList([task(ID_C, 'tarefa', '2026-12-29')], [])
  let result = null
  t.store.quickAddHabit(ID_A, ' beber   água ', (r) => (result = r))
  assert.equal(result, null, 'ainda esperando o host')
  assert.deepEqual(t.lastSave().habits, [habit({ id: ID_A, text: 'beber água' })])
  assert.equal(t.lastSave().tasks.length, 1)
  t.reply(t.lastSave())
  assert.deepEqual(result, { ok: true })
  let again = null
  t.store.quickAddHabit(ID_A, 'beber água', (r) => (again = r))
  assert.deepEqual(again, { ok: true }, 'já gravado: confirma sem duplicar')
  assert.equal(t.snap().habits.length, 1)
  assert.equal(t.saves().length, 1)

  const failing = setup()
  failing.hostList([], [])
  let r1 = null
  failing.store.quickAddHabit(ID_A, 'ler', (r) => (r1 = r))
  failing.advance(2000)
  assert.deepEqual(r1, { ok: false, reason: 'io' }, 'sem resposta em 2 s')
  assert.equal(failing.snap().habits.length, 1, 'o hábito já está na lista e o store segue tentando')
  let r2 = null
  failing.store.quickAddHabit(ID_A, 'ler', (r) => (r2 = r))
  assert.equal(failing.snap().habits.length, 1, 'mesmo id: sem duplicar')
  failing.reply(failing.lastSave())
  assert.deepEqual(r2, { ok: true })

  const full = setup()
  full.hostList([], Array.from({ length: 20 }, (_, i) => habit({ id: (i + 1).toString(16).padStart(16, '0') })))
  let r3 = null
  full.store.quickAddHabit(ID_A, 'x', (r) => (r3 = r))
  assert.deepEqual(r3, { ok: false, reason: 'full' })
  let r4 = null
  full.store.quickAddHabit(ID_B, '   ', (r) => (r4 = r))
  assert.deepEqual(r4, { ok: false, reason: 'empty' })
  let r5 = null
  full.store.quickAddHabit(ID_B, 'a'.repeat(121), (r) => (r5 = r))
  assert.deepEqual(r5, { ok: false, reason: 'long' })
})

test('store: falha de gravação de um hábito repete a lista inteira (tarefas e hábitos) sem perder nada', () => {
  const t = setup()
  const list = [task(ID_A, 'a', '2026-12-29')]
  t.hostList(list, [habit()])
  t.store.toggleHabit(ID_D)
  const first = t.lastSave()
  t.reply(first, { ok: false, reason: 'io' })
  assert.equal(t.snap().status, 'retrying')
  t.advance(5000)
  assert.equal(t.saves().length, 2)
  assert.deepEqual(t.lastSave().tasks, list)
  assert.deepEqual(t.lastSave().habits, first.habits)
  t.reply(t.lastSave())
  assert.equal(t.snap().status, 'idle')
})

test('store: a poda das tarefas não mexe nos hábitos', () => {
  const t = setup()
  t.hostList([task(ID_A, 'antiga feita', '2026-12-10', '2026-12-10'), task(ID_B, 'pendente', '2026-12-29')], [habit()])
  t.store.toggleHabit(ID_D)
  assert.deepEqual(t.lastSave().tasks.map((x) => x.id), [ID_B])
  assert.equal(t.lastSave().habits.length, 1)
})

// ---------- privacidade e arquivos ----------

test('os arquivos novos não usam localStorage nem console nem Avisos; o hábito não passa pelos lembretes nem pelo celular', () => {
  for (const file of ['../../src/lib/habits.ts', '../../src/components/habits-column.tsx', '../../src/lib/tasks-store.ts', '../../src/components/tasks-view.tsx']) {
    const source = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    assert.ok(!/localStorage|sessionStorage|indexedDB/.test(source), `${file}: armazenamento do navegador`)
    assert.ok(!/console\./.test(source), `${file}: console`)
    assert.ok(!/pushNotice|document\.title/.test(source), `${file}: Avisos ou título da janela`)
  }
  for (const file of ['../../src/hooks/use-reminders.ts', '../../src/components/reminder-peek.tsx', '../../src/lib/remote.ts']) {
    assert.ok(!/habit/i.test(read(file)), `${file}: hábito fora dos avisos e do celular`)
  }
  assert.ok(!/habit/i.test(read('../../../host/notch2.ps1').split('\n').filter((l) => /Write-NotchLog/.test(l)).join('\n')), 'o log do host não fala de hábito')
  // o foco guarda só o id do hábito: o texto nunca vai para o cartão do foco
  const focus = read('../../src/lib/focus-cycle.ts')
  assert.ok(!/habit/i.test(focus.replace(/\/\/.*$/gm, '')))
})

test('a coluna de hábitos: ligada à tela, com os seletores que a cena usa e o botão de repetir da tarefa', () => {
  const view = read('../../src/components/tasks-view.tsx')
  assert.match(view, /<HabitsColumn/)
  assert.match(view, /data-task-repeat/)
  assert.match(view, /Repetir \(vira hábito, sem horário\)/)
  assert.match(view, /disabled=\{habitsFull\}/, 'desligado com 20 hábitos')
  assert.match(view, /actions\.toHabit\(id\)/)
  const column = read('../../src/components/habits-column.tsx')
  for (const part of ['data-habit-row', 'data-habit-check', 'data-habit-text', 'data-habit-edit', 'data-habit-day=', 'data-habit-late', 'data-habit-trash', 'data-habits-input', 'data-part="habits-empty"', 'Nenhum hábito. Escreva um, ou use o botão de repetir numa tarefa.', 'Novo hábito…']) {
    assert.ok(column.includes(part), `falta ${part}`)
  }
  assert.match(column, /event\.stopPropagation\(\)/, 'Esc sai do campo sem fechar o painel')
  const apps = read('../../src/components/apps-tab.tsx')
  assert.match(apps, /habitArgs\(parsed\.text\)/)
  assert.match(apps, /'habit\.new': '>habito '/)
  const panel = read('../../src/components/panel-view.tsx')
  assert.match(panel, /quickHabit=\{can\(capabilities, 'tasks'\) \? tasksActions\.quickAddHabit : undefined\}/)
})

test('limites: 20 hábitos e 120 letras são os mesmos nos dois lados', () => {
  const ps = read('../../../host/tasks.ps1')
  assert.equal(Number(/\$HABITS_MAX\s*=\s*(\d+)/.exec(ps)?.[1]), tasks.HABITS_MAX)
  assert.equal(Number(/\$TASK_TEXT_MAX\s*=\s*(\d+)/.exec(ps)[1]), tasks.TASK_TEXT_MAX)
  assert.equal(habits.ALL_DAYS, 127)
})
