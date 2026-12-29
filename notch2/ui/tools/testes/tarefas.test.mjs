// Notch › Lista de hoje, parte 1 (tarefas): dia local e virada do dia, contador, poda, o comando da busca ("> tarefa comprar pão"), o store (uma gravação por vez,
// mudança no meio, repetições, lista que não carregou), as listas de mensagens (skip, drop e off) e a privacidade (nada de localStorage, console nem pushNotice).
// Sem React: o desenho está na cena tarefas.mjs
// Rodar (em notch2/ui): node --test tools/testes/tarefas.test.mjs
import './ts.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'

globalThis.window = globalThis.window ?? {}
const require = createRequire(import.meta.url)
const tasks = await import('../../src/lib/tasks.ts')
const { createTasksStore, createTaskReminderSource, REPLY_WAIT_MS, RETRY_MS, RETRIES_MAX } = await import('../../src/lib/tasks-store.ts')
const reminders = await import('../../src/lib/reminders.ts')
const remote = await import('../../src/lib/remote.ts')
const caps = await import('../../src/lib/capabilities.ts')
const launcher = await import('../../src/lib/launcher.ts')
const { MIRROR_TYPES } = require('../../../phone/mirror.js')
const { RULES, WATCH_TYPES } = require('../../../phone/relay.js')

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const ID_A = '9f2c41d07be8a635'
const ID_B = '0123456789abcdef'
const ID_C = 'aaaaaaaaaaaaaaaa'
const ID_D = 'bbbbbbbbbbbbbbbb'

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime() // hora local

// ---------- dia local ----------

test('dayKey: dia local às 23:59 e às 00:00 (e virada de ano)', () => {
  assert.equal(tasks.dayKey(at(2026, 12, 29, 23, 59)), '2026-12-29')
  assert.equal(tasks.dayKey(at(2026, 12, 30, 0, 0)), '2026-12-30')
  assert.equal(tasks.dayKey(at(2026, 12, 31, 23, 59)), '2026-12-31')
  assert.equal(tasks.dayKey(at(2027, 1, 1, 0, 0)), '2027-01-01')
  assert.equal(tasks.dayKey(at(2028, 2, 29, 12)), '2028-02-29', 'ano bissexto')
})

test('dayDiff e dayShift contam pelas partes do texto, sem hora de verão no meio', () => {
  assert.equal(tasks.dayDiff('2026-12-28', '2026-12-29'), 1)
  assert.equal(tasks.dayDiff('2026-12-31', '2027-01-01'), 1)
  assert.equal(tasks.dayDiff('2027-01-01', '2026-12-31'), -1)
  assert.equal(tasks.dayDiff('2026-12-29', '2026-12-29'), 0)
  assert.equal(tasks.dayDiff('2026-12-19', '2026-12-29'), 10)
  assert.equal(tasks.dayDiff('2026-03-01', '2026-11-01'), 245, 'passa pelas mudanças de horário')
  assert.equal(tasks.dayShift('2027-01-01', -1), '2026-12-31')
  assert.equal(tasks.dayShift('2028-03-01', -1), '2028-02-29')
  assert.equal(tasks.dayShift('2026-12-29', 0), '2026-12-29')
})

// ---------- texto ----------

test('cleanTaskText junta espaços, tira quebras e tabs e apara', () => {
  assert.equal(tasks.cleanTaskText('  comprar   pão \n e\tleite  '), 'comprar pão e leite')
  assert.equal(tasks.cleanTaskText('\n\n'), '')
  assert.ok(tasks.isTaskTextOk('a'.repeat(120)))
  assert.ok(!tasks.isTaskTextOk('a'.repeat(121)))
  assert.ok(!tasks.isTaskTextOk(''))
})

// ---------- virada do dia ----------

const task = (id, text, day, doneDay = '') => ({ id, text, day, time: '', alertAt: 0, doneDay })

test('virada do dia: a não feita passa para hoje com "de ontem"; a feita some no dia seguinte', () => {
  const list = [task(ID_A, 'pendente', '2026-12-28'), task(ID_B, 'feita ontem', '2026-12-28', '2026-12-28'), task(ID_C, 'feita hoje', '2026-12-29', '2026-12-29'), task(ID_D, 'de hoje', '2026-12-29')]
  assert.deepEqual(tasks.visibleTasks(list, '2026-12-28').map((t) => t.id), [ID_A, ID_B, ID_C, ID_D], 'ontem: tudo aparece (a feita "amanhã" conta como de hoje)')
  assert.deepEqual(tasks.visibleTasks(list, '2026-12-29').map((t) => t.id), [ID_A, ID_C, ID_D], 'hoje: some a feita ontem; a pendente de ontem segue')
  assert.equal(tasks.carriedLabel('2026-12-28', '2026-12-29'), 'de ontem')
  assert.equal(tasks.carriedLabel('2026-12-29', '2026-12-29'), '')
  assert.deepEqual(tasks.dayCount(list, '2026-12-29'), { done: 1, total: 3 })
})

test('dez dias com o PC desligado: a pendente aparece com a data, o horário velho não importa', () => {
  assert.equal(tasks.carriedLabel('2026-12-19', '2026-12-29'), 'de 19/12')
  assert.equal(tasks.carriedLabel('2026-12-05', '2027-01-05'), 'de 05/12')
  const list = [task(ID_A, 'velha', '2026-12-19')]
  assert.deepEqual(tasks.visibleTasks(list, '2026-12-29').map((t) => t.id), [ID_A])
  assert.equal(tasks.nextTask(list, '2026-12-29')?.id, ID_A)
})

test('relógio que voltou: dia maior que hoje conta como hoje e nada some', () => {
  const list = [task(ID_A, 'do futuro', '2026-12-31'), task(ID_B, 'feita no futuro', '2026-12-30', '2026-12-31')]
  assert.deepEqual(tasks.visibleTasks(list, '2026-12-29').map((t) => t.id), [ID_A, ID_B])
  assert.equal(tasks.carriedLabel('2026-12-31', '2026-12-29'), '', 'sem "de ontem" para o que ainda vai chegar')
  assert.equal(tasks.pruneTasks(list, '2026-12-29').length, 2, 'a poda também não toca no futuro')
})

test('nextTask é a primeira que aparece e não está feita', () => {
  const list = [task(ID_A, 'feita', '2026-12-29', '2026-12-29'), task(ID_B, 'segunda', '2026-12-29'), task(ID_C, 'terceira', '2026-12-29')]
  assert.equal(tasks.nextTask(list, '2026-12-29')?.id, ID_B)
  assert.equal(tasks.nextTask([list[0]], '2026-12-29'), null)
  assert.equal(tasks.nextTask([], '2026-12-29'), null)
})

test('poda: saem as feitas anteriores a ontem; a de ontem fica um dia; passou de 100, saem as feitas mais antigas; pendente nunca sai', () => {
  const list = [task(ID_A, 'a', '2026-12-20', '2026-12-26'), task(ID_B, 'b', '2026-12-20', '2026-12-28'), task(ID_C, 'c', '2026-12-20'), task(ID_D, 'd', '2026-12-29', '2026-12-29')]
  assert.deepEqual(tasks.pruneTasks(list, '2026-12-29').map((t) => t.id), [ID_B, ID_C, ID_D])
  const many = Array.from({ length: 105 }, (_, i) => task(i.toString(16).padStart(16, '0'), `t${i}`, '2026-12-29', i < 60 ? '' : i % 2 ? '2026-12-28' : '2026-12-29'))
  const pruned = tasks.pruneTasks(many, '2026-12-29')
  assert.equal(pruned.length, 100)
  assert.equal(pruned.filter((t) => t.doneDay === '').length, 60, 'nenhuma pendente saiu')
  assert.equal(pruned.filter((t) => t.doneDay === '2026-12-28').length, many.filter((t) => t.doneDay === '2026-12-28').length - 5, 'saíram as 5 feitas mais antigas')
})

test('limite de 50 à vista: a lista cheia recusa; as feitas de ontem não contam', () => {
  const full = Array.from({ length: 50 }, (_, i) => task(i.toString(16).padStart(16, '0'), `t${i}`, '2026-12-29'))
  assert.ok(tasks.isListFull(full, '2026-12-29'))
  assert.ok(!tasks.isListFull(full.slice(1), '2026-12-29'))
  const yesterdayDone = Array.from({ length: 50 }, (_, i) => task(i.toString(16).padStart(16, '0'), `t${i}`, '2026-12-28', '2026-12-28'))
  assert.ok(!tasks.isListFull(yesterdayDone, '2026-12-29'))
  assert.equal(tasks.TASKS_SHOWN_MAX, 50)
  assert.equal(tasks.TASK_TEXT_MAX, 120)
})

// ---------- validação da lista do host ----------

test('parseTasksMessage: item torto sai, id repetido (inclusive entre tarefas e hábitos) fica o primeiro, a ordem é a do host', () => {
  const habit = { id: ID_D, text: 'beber água', days: 127, last: '', streak: 0, prevLast: '', prevStreak: 0 }
  const out = tasks.parseTasksMessage(
    [task(ID_B, 'b', '2026-12-29'), { id: 'torto', text: 'x', day: '2026-12-29', time: '', alertAt: 0, doneDay: '' }, task(ID_A, 'a', '2026-12-29'), task(ID_A, 'repetida', '2026-12-29'), { ...task(ID_C, '', '2026-12-29') }, { ...task(ID_C, 'sem dia', 'ontem') }],
    [habit, { ...habit, id: ID_B, text: 'repete id de tarefa' }, { ...habit, id: ID_C, days: 0 }],
  )
  assert.deepEqual(out.tasks.map((t) => t.id), [ID_B, ID_A])
  assert.deepEqual(out.habits.map((h) => h.id), [ID_D])
  assert.deepEqual(tasks.parseTasksMessage(null, undefined), { tasks: [], habits: [] })
})

test('parseTasksMessage preserva horário, aviso e hábitos como vieram', () => {
  const t = { id: ID_A, text: 'ligar', day: '2026-12-29', time: '14:30', alertAt: 1798565400000, doneDay: '' }
  const h = { id: ID_B, text: 'água', days: 62, last: '2026-12-28', streak: 5, prevLast: '2026-12-27', prevStreak: 4 }
  assert.deepEqual(tasks.parseTasksMessage([t], [h]), { tasks: [t], habits: [h] })
})

// ---------- comando da busca ----------

test('taskArgs: "tarefa x", "hoje x" e "Tarefa x" casam; "tarefas", "tarefa" sozinho e "hojeou" não', () => {
  assert.equal(tasks.taskArgs('tarefa comprar pão'), 'comprar pão')
  assert.equal(tasks.taskArgs('hoje comprar pão'), 'comprar pão')
  assert.equal(tasks.taskArgs('Tarefa x'), 'x')
  assert.equal(tasks.taskArgs('  tarefa   ligar pro João '), 'ligar pro João')
  assert.equal(tasks.taskArgs('tarefas'), null)
  assert.equal(tasks.taskArgs('tarefas x'), null)
  assert.equal(tasks.taskArgs('tarefa'), null, 'sem texto depois: a lista de comandos continua (inclusive "Gerenciador de tarefas")')
  assert.equal(tasks.taskArgs('tarefa '), null)
  assert.equal(tasks.taskArgs('hoje'), null)
  assert.equal(tasks.taskArgs('hojeou x'), null)
  assert.equal(tasks.taskArgs('nota x'), null)
  assert.equal(tasks.taskArgs(''), null)
})

test('taskRowText limpa o texto e avisa quando passa de 120', () => {
  assert.deepEqual(tasks.taskRowText('  comprar   pão ', at(2026, 12, 29, 10)), { text: 'comprar pão', body: 'comprar pão', time: '', passed: false, tooLong: false, needsText: false })
  assert.equal(tasks.taskRowText('a'.repeat(121)).tooLong, true)
  assert.equal(tasks.taskRowText('a'.repeat(120)).tooLong, false)
})

test('os textos dos motivos da busca e do topo', () => {
  assert.equal(tasks.taskFailureText('full'), 'Já são 50: conclua ou apague alguma')
  assert.equal(tasks.taskFailureText('long'), 'Passou de 120 letras')
  assert.equal(tasks.taskFailureText('io'), 'Não deu para guardar. Tente de novo')
  assert.equal(tasks.taskFailureText('invalid'), 'Não deu para guardar. Tente de novo')
  assert.equal(tasks.tasksStatusText('idle'), '')
  assert.equal(tasks.tasksStatusText('retrying'), 'Não salvou. Tentando de novo…')
  assert.equal(tasks.tasksStatusText('failed'), 'Não deu para salvar')
})

test('id novo: 16 hexadecimais minúsculos', () => {
  assert.match(tasks.newTaskId(), /^[0-9a-f]{16}$/)
  assert.ok(tasks.isTaskId(ID_A) && !tasks.isTaskId('ABC') && !tasks.isTaskId(5))
})

// ---------- o store, com relógio e timers de mentira ----------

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
  const hostList = (list, habits = [], ok = true) => store.onHostMessage({ type: 'tasks', ok, tasks: list, habits })
  const snap = () => store.getSnapshot()
  return { store, sent, saves, lastSave, advance, reply, hostList, snap, timers, setTime: (v) => (time = v), now: () => time }
}

const HABIT = { id: ID_D, text: 'beber água', days: 127, last: '2026-12-28', streak: 5, prevLast: '2026-12-27', prevStreak: 4 }

test('store: sem lista carregada nenhuma ação grava', () => {
  const t = setup()
  assert.deepEqual(t.store.add('x'), { ok: false, reason: 'notReady' })
  assert.equal(t.store.toggle(ID_A), false)
  assert.equal(t.store.remove(ID_A), false)
  assert.equal(t.saves().length, 0)
  t.store.load()
  assert.deepEqual(t.sent, [{ type: 'tasks' }], 'só o pedido da lista')
})

test('store: ok:false (arquivo preso) não vira vazio e nada grava; a lista que chega depois destrava', () => {
  const t = setup()
  t.hostList([], [], false)
  assert.deepEqual({ loaded: t.snap().loaded, failed: t.snap().failed, count: t.snap().tasks.length }, { loaded: true, failed: true, count: 0 })
  assert.equal(t.store.add('x').ok, false)
  assert.equal(t.saves().length, 0)
  let result = null
  t.store.quickAdd(ID_A, 'comprar pão', (r) => (result = r))
  assert.deepEqual(result, { ok: false, reason: 'io' })
  assert.equal(t.saves().length, 0)
  assert.ok(t.sent.some((m) => m.type === 'tasks'), 'o quickAdd pede a lista de novo')
  t.hostList([task(ID_B, 'velha', '2026-12-29')])
  assert.equal(t.snap().failed, false)
  assert.equal(t.snap().tasks.length, 1)
})

test('store: falha de leitura depois de uma lista boa não apaga a lista', () => {
  const t = setup()
  t.hostList([task(ID_A, 'fica', '2026-12-29')])
  t.hostList([], [], false)
  assert.equal(t.snap().failed, false)
  assert.equal(t.snap().tasks.length, 1)
})

test('store: criar põe no fim, com o dia de hoje, e grava na hora (sem espera)', () => {
  const t = setup()
  t.hostList([task(ID_C, 'primeira', '2026-12-29')])
  const r = t.store.add('  comprar   pão  ')
  assert.deepEqual(r, { ok: true, id: ID_A })
  assert.equal(t.saves().length, 1, 'na hora')
  assert.deepEqual(t.lastSave().tasks.map((x) => x.text), ['primeira', 'comprar pão'])
  assert.deepEqual(t.snap().tasks[1], { id: ID_A, text: 'comprar pão', day: '2026-12-29', time: '', alertAt: 0, doneDay: '' })
  assert.deepEqual(t.store.add('   '), { ok: false, reason: 'empty' })
  assert.deepEqual(t.store.add('a'.repeat(121)), { ok: false, reason: 'long' })
})

test('store: lista cheia (50 à vista) recusa e nunca joga fora', () => {
  const t = setup()
  t.hostList(Array.from({ length: 50 }, (_, i) => task(i.toString(16).padStart(16, '0'), `t${i}`, '2026-12-29')))
  assert.deepEqual(t.store.add('uma a mais'), { ok: false, reason: 'full' })
  assert.equal(t.saves().length, 0)
  assert.equal(t.snap().tasks.length, 50)
})

test('store: uma gravação por vez; o que muda no meio vai na seguinte', () => {
  const t = setup()
  t.hostList([task(ID_C, 'a', '2026-12-29')])
  t.store.add('um')
  t.store.add('dois')
  t.store.toggle(ID_C)
  assert.equal(t.saves().length, 1, 'a primeira ainda sem resposta')
  assert.deepEqual(t.saves()[0].tasks.map((x) => x.text), ['a', 'um'])
  t.reply(t.saves()[0])
  assert.equal(t.saves().length, 2)
  assert.deepEqual(t.saves()[1].tasks.map((x) => x.text), ['a', 'um', 'dois'])
  assert.equal(t.saves()[1].tasks[0].doneDay, '2026-12-29')
  assert.ok(t.saves()[1].seq > t.saves()[0].seq)
  t.reply(t.saves()[1])
  assert.equal(t.saves().length, 2, 'nada mais para mandar')
})

test('store: resposta com seq antigo é ignorada', () => {
  const t = setup()
  t.hostList([])
  t.store.add('um')
  const first = t.saves()[0]
  t.advance(REPLY_WAIT_MS) // sem resposta: falha e repete depois
  t.advance(RETRY_MS)
  assert.equal(t.saves().length, 2)
  t.reply(first, { ok: false, reason: 'invalid' }) // a resposta velha chega agora
  assert.equal(t.snap().status, 'retrying', 'ignorada: nada mudou')
  t.reply(t.saves()[1])
  assert.equal(t.snap().status, 'idle')
})

test('store: sem resposta em 2 s é falha; repete em 5 s, até 3 vezes; ação nova zera a conta', () => {
  const t = setup()
  t.hostList([])
  t.store.add('um')
  t.advance(REPLY_WAIT_MS)
  assert.equal(t.snap().status, 'retrying')
  for (let n = 1; n <= RETRIES_MAX; n++) {
    t.advance(RETRY_MS)
    assert.equal(t.saves().length, n + 1, `repetição ${n}`)
    t.advance(REPLY_WAIT_MS)
  }
  assert.equal(t.snap().status, 'failed', 'depois de 3 repetições')
  t.advance(RETRY_MS * 3)
  assert.equal(t.saves().length, RETRIES_MAX + 1, 'parou de repetir')
  t.store.add('dois') // ação nova recomeça
  assert.equal(t.saves().length, RETRIES_MAX + 2)
  assert.equal(t.snap().status, 'idle')
  assert.deepEqual(t.lastSave().tasks.map((x) => x.text), ['um', 'dois'], 'a repetição leva tudo o que mudou')
})

test('store: io repete em 5 s; ok no meio limpa o aviso', () => {
  const t = setup()
  t.hostList([])
  t.store.add('um')
  t.reply(t.saves()[0], { ok: false, reason: 'io' })
  assert.equal(t.snap().status, 'retrying')
  assert.equal(t.saves().length, 1)
  t.advance(RETRY_MS)
  assert.equal(t.saves().length, 2)
  t.reply(t.saves()[1])
  assert.equal(t.snap().status, 'idle')
})

test('store: invalid falha na hora, sem repetir; [Tentar de novo] manda de novo', () => {
  const t = setup()
  t.hostList([])
  t.store.add('um')
  t.reply(t.saves()[0], { ok: false, reason: 'invalid' })
  assert.equal(t.snap().status, 'failed')
  t.advance(RETRY_MS * 4)
  assert.equal(t.saves().length, 1)
  t.store.retry()
  assert.equal(t.saves().length, 2)
  assert.equal(t.snap().status, 'idle')
})

test('store: a lista do host que chega com mudança local pendente é ignorada', () => {
  const t = setup()
  t.hostList([task(ID_C, 'antiga', '2026-12-29')])
  t.store.add('nova')
  t.hostList([task(ID_C, 'antiga', '2026-12-29')]) // gravação no ar
  assert.deepEqual(t.snap().tasks.map((x) => x.text), ['antiga', 'nova'])
  t.reply(t.saves()[0])
  t.hostList([task(ID_C, 'antiga', '2026-12-29'), task(ID_A, 'nova', '2026-12-29'), task(ID_B, 'de outra janela', '2026-12-29')])
  assert.deepEqual(t.snap().tasks.map((x) => x.text), ['antiga', 'nova', 'de outra janela'], 'sem pendência, a lista do host vale')
})

test('store: marcar, editar, apagar e subir', () => {
  const t = setup()
  t.hostList([task(ID_A, 'a', '2026-12-29'), task(ID_B, 'b', '2026-12-29'), task(ID_C, 'c', '2026-12-29')])
  const flush = () => t.reply(t.lastSave())
  t.store.toggle(ID_B)
  assert.equal(t.snap().tasks[1].doneDay, '2026-12-29')
  flush()
  t.store.toggle(ID_B)
  assert.equal(t.snap().tasks[1].doneDay, '')
  flush()
  assert.equal(t.store.edit(ID_C, '   c   editada '), true)
  assert.equal(t.snap().tasks[2].text, 'c editada')
  flush()
  assert.equal(t.store.edit(ID_C, '   '), false, 'vazio volta ao texto anterior (não muda nada)')
  assert.equal(t.store.edit(ID_C, 'c editada'), false, 'igual não grava')
  assert.equal(t.snap().tasks[2].text, 'c editada')
  const before = t.saves().length
  assert.equal(t.store.up(ID_C), true)
  assert.deepEqual(t.snap().tasks.map((x) => x.id), [ID_A, ID_C, ID_B])
  flush()
  assert.equal(t.store.up(ID_A), false, 'a primeira não sobe')
  assert.equal(t.saves().length, before + 1)
  assert.equal(t.store.remove(ID_C), true)
  assert.deepEqual(t.snap().tasks.map((x) => x.id), [ID_A, ID_B])
  assert.equal(t.store.remove(ID_C), false, 'já não existe')
})

test('store: subir troca com a tarefa visível de cima (a feita de ontem escondida não conta)', () => {
  const t = setup()
  t.hostList([task(ID_A, 'a', '2026-12-29'), task(ID_D, 'feita ontem', '2026-12-28', '2026-12-28'), task(ID_B, 'b', '2026-12-29')])
  t.store.up(ID_B)
  assert.deepEqual(t.snap().tasks.map((x) => x.id), [ID_B, ID_D, ID_A], 'passou por cima da escondida e trocou com a visível')
})

test('store: toggle usa o dia de agora (virada do dia é conta)', () => {
  const t = setup([ID_A], at(2026, 12, 29, 23, 59))
  t.hostList([task(ID_B, 'x', '2026-12-29')])
  t.store.toggle(ID_B)
  assert.equal(t.snap().tasks[0].doneDay, '2026-12-29')
  t.reply(t.lastSave())
  t.setTime(at(2026, 12, 30, 0, 0))
  t.store.toggle(ID_B)
  assert.equal(t.snap().tasks[0].doneDay, '', 'desmarca')
  t.reply(t.lastSave())
  t.store.toggle(ID_B)
  assert.equal(t.snap().tasks[0].doneDay, '2026-12-30')
})

test('store: a poda sai junto da gravação (feitas anteriores a ontem)', () => {
  const t = setup([ID_C])
  t.hostList([task(ID_A, 'velha feita', '2026-12-20', '2026-12-25'), task(ID_B, 'pendente', '2026-12-20')])
  t.store.add('nova')
  assert.deepEqual(t.lastSave().tasks.map((x) => x.id), [ID_B, ID_C])
  assert.deepEqual(t.snap().tasks.map((x) => x.id), [ID_B, ID_C])
})

test('store: preserva hábitos, horário e aviso como vieram', () => {
  const t = setup()
  const withTime = { ...task(ID_A, 'com hora', '2026-12-29'), time: '14:30', alertAt: 1798565400000 }
  t.hostList([withTime], [HABIT])
  t.store.add('outra')
  t.reply(t.lastSave())
  t.store.toggle(ID_A) // feita: o aviso some, a hora fica
  const save = t.lastSave()
  assert.deepEqual(save.habits, [HABIT])
  assert.equal(save.tasks[0].time, '14:30')
  assert.equal(save.tasks[0].alertAt, 0)
  t.reply(save)
  t.store.edit(ID_A, '14:30 com hora, editada') // a mesma hora fica
  assert.equal(t.lastSave().tasks[0].time, '14:30')
  assert.deepEqual(t.snap().habits, [HABIT])
})

test('store.quickAdd: grava e avisa ok quando o host confirma', () => {
  const t = setup()
  t.hostList([])
  const results = []
  t.store.quickAdd(ID_A, '  comprar pão ', (r) => results.push(r))
  assert.equal(t.saves().length, 1)
  assert.deepEqual(t.lastSave().tasks.map((x) => [x.id, x.text]), [[ID_A, 'comprar pão']])
  assert.deepEqual(results, [])
  t.reply(t.lastSave())
  assert.deepEqual(results, [{ ok: true }])
  t.advance(10_000)
  assert.equal(results.length, 1, 'avisa uma vez só')
})

test('store.quickAdd: sem resposta em 2 s avisa falha, a tarefa já está na lista e o segundo Enter (mesmo id) não duplica', () => {
  const t = setup()
  t.hostList([])
  const results = []
  t.store.quickAdd(ID_A, 'comprar pão', (r) => results.push(r))
  t.advance(REPLY_WAIT_MS)
  assert.deepEqual(results, [{ ok: false, reason: 'io' }])
  assert.equal(t.snap().tasks.length, 1, 'nada se perde')
  t.store.quickAdd(ID_A, 'comprar pão', (r) => results.push(r)) // segundo Enter: mesmo id
  assert.equal(t.snap().tasks.length, 1, 'não duplica')
  assert.equal(t.saves().length, 2, 'tenta já, sem esperar a repetição')
  t.reply(t.lastSave())
  assert.deepEqual(results[1], { ok: true })
  assert.equal(t.snap().tasks.length, 1)
})

test('store.quickAdd: uma confirmação tardia ainda vale; invalid avisa o motivo; cancelar não avisa ninguém', () => {
  const t = setup()
  t.hostList([])
  const results = []
  t.store.quickAdd(ID_A, 'um', (r) => results.push(['um', r]))
  t.advance(REPLY_WAIT_MS)
  t.reply(t.lastSave()) // tarde: o seq ainda está no ar (o timeout da gravação é o mesmo)
  const cancel = t.store.quickAdd(ID_B, 'dois', (r) => results.push(['dois', r]))
  cancel()
  t.reply(t.lastSave())
  assert.equal(results.filter((r) => r[0] === 'dois').length, 0)
  t.store.quickAdd(ID_C, 'três', (r) => results.push(['três', r]))
  t.reply(t.lastSave(), { ok: false, reason: 'invalid' })
  assert.deepEqual(results.at(-1), ['três', { ok: false, reason: 'invalid' }])
})

test('store.quickAdd: vazio, grande demais e lista cheia', () => {
  const t = setup()
  t.hostList(Array.from({ length: 50 }, (_, i) => task(i.toString(16).padStart(16, '0'), `t${i}`, '2026-12-29')))
  const results = []
  t.store.quickAdd(ID_A, '  ', (r) => results.push(r))
  t.store.quickAdd(ID_A, 'a'.repeat(121), (r) => results.push(r))
  t.store.quickAdd(ID_A, 'cabe?', (r) => results.push(r))
  assert.deepEqual(results, [{ ok: false, reason: 'empty' }, { ok: false, reason: 'long' }, { ok: false, reason: 'full' }])
  assert.equal(t.saves().length, 0)
})

test('store.flushNow manda o que esperava a repetição', () => {
  const t = setup()
  t.hostList([])
  t.store.add('um')
  t.reply(t.lastSave(), { ok: false, reason: 'io' })
  assert.equal(t.saves().length, 1)
  t.store.flushNow()
  assert.equal(t.saves().length, 2)
})

// ---------- capacidade, comandos e listas de mensagens ----------

test('capacidade ausente = sem comando e sem pedido (só com a capacidade dita pelo host)', () => {
  assert.equal(caps.can({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} }, 'tasks'), false)
  assert.equal(caps.can({ platform: 'linux', shell: 'electron', hostVersion: '', caps: { tasks: false } }, 'tasks'), false)
  assert.equal(caps.can({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: { tasks: true } }, 'tasks'), true)
  const base = { modules: {}, game: false, layout: 'notch', powerAvailable: true, muted: false }
  const without = launcher.availableCommands({ ...base, caps: { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: {} } }).map((c) => c.id)
  assert.ok(!without.includes('tasks.open') && !without.includes('task.new'))
  const withTasks = launcher.availableCommands({ ...base, caps: { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: { tasks: true } } }).map((c) => c.id)
  assert.ok(withTasks.includes('tasks.open') && withTasks.includes('task.new'))
  const hook = read('../../src/hooks/use-tasks.ts')
  const guard = hook.indexOf('if (!enabled) return')
  assert.ok(guard > 0 && hook.indexOf('store.load()') > guard && hook.indexOf('onHostMessage(store.onHostMessage)') > guard, 'sem capacidade o hook não pede a lista nem assina o host')
})

test('comandos: "Lista de hoje" é sugerido sem ">", "Tarefa…" só com ">"; ambos antes dos system.*; ">tarefa" sozinho ainda acha "Gerenciador de tarefas"', () => {
  const ctx = { caps: { platform: 'windows', shell: 'wpf-webview2', hostVersion: '', caps: { tasks: true } }, modules: {}, game: false, layout: 'notch', powerAvailable: true, muted: false }
  assert.ok(launcher.suggestCommands(ctx, 'tarefas').some((c) => c.id === 'tasks.open'), 'sem o ">"')
  assert.ok(!launcher.suggestCommands(ctx, 'tarefa').some((c) => c.id === 'task.new'), '"Tarefa…" só com o ">"')
  assert.ok(launcher.searchCommands(ctx, 'tarefa').some((c) => c.id === 'task.new'), 'com o ">"')
  assert.ok(launcher.searchCommands(ctx, 'hoje').some((c) => c.id === 'tasks.open'), '">hoje" acha a lista')
  const ids = launcher.LAUNCHER_COMMANDS.map((c) => c.id)
  assert.ok(ids.indexOf('tasks.open') < ids.indexOf('system.sleep') && ids.indexOf('task.new') < ids.indexOf('system.sleep'))
  assert.equal(launcher.LAUNCHER_COMMANDS.find((c) => c.id === 'task.new').prefixOnly, true)
  assert.equal(launcher.LAUNCHER_COMMANDS.find((c) => c.id === 'task.new').needs, 'tasks')
  assert.equal(launcher.LAUNCHER_COMMANDS.find((c) => c.id === 'tasks.open').needs, 'tasks')
})

test('listas de mensagens: tasks e tasksResult são skip; tasks e tasksSave são drop; a capacidade é off no celular', () => {
  for (const type of ['tasks', 'tasksResult']) assert.equal(remote.MIRROR_KIND[type], 'skip', type)
  for (const type of ['tasks', 'tasksSave']) assert.equal(remote.RELAY_KIND[type], 'drop', type)
  assert.equal(remote.REMOTE_CAPS.tasks, 'off')
  const phone = remote.remoteCapabilities({ platform: 'windows', shell: 'wpf-webview2', hostVersion: '1', caps: { tasks: true } })
  assert.equal(caps.can(phone, 'tasks'), false, 'no celular a capacidade vale false')
})

test('as mensagens da lista de hoje não estão nas listas do que passa para o celular (TS, mirror.js, relay.js, phone-mirror.ps1)', () => {
  const types = ['tasks', 'tasksSave', 'tasksResult']
  const hostSource = read('../../../host/phone-mirror.ps1')
  const relaySource = read('../../../phone/relay.js')
  const mirrorSource = read('../../../phone/mirror.js')
  for (const type of types) {
    assert.ok(!MIRROR_TYPES.includes(type), `${type} em MIRROR_TYPES`)
    assert.ok(!(type in RULES), `${type} em RULES`)
    assert.ok(!WATCH_TYPES.includes(type), `${type} em WATCH_TYPES`)
    assert.ok(!hostSource.includes(`'${type}'`), `${type} no phone-mirror.ps1`)
    assert.ok(!relaySource.includes(`'${type}'`) && !mirrorSource.includes(`'${type}'`), `${type} em relay.js ou mirror.js`)
  }
})

test('tasksResult não entra nos eventos do sono (com uma gravação por vez só a última resposta importa) e o host tem os dois casos', () => {
  const sleep = read('../../../host/sleep.ps1')
  const line = /\$SLEEP_EVENT_TYPES\s*=\s*([^\n]*)/.exec(sleep)[1]
  assert.ok(!line.includes("'tasksResult'") && !line.includes("'tasks'"))
  const main = read('../../../host/notch2.ps1')
  for (const type of ['tasks', 'tasksSave']) assert.match(main, new RegExp(`'${type}'\\s*\\{`), type)
  assert.match(read('../../../host/capabilities.ps1'), /tasks\s*=\s*\{ \[bool\]\$TASKS_READY \}/)
})

test('os limites da interface e do host são os mesmos', () => {
  const ps = read('../../../host/tasks.ps1')
  assert.equal(Number(/\$TASKS_MAX\s*=\s*(\d+)/.exec(ps)[1]), tasks.TASKS_FILE_MAX)
  assert.equal(Number(/\$HABITS_MAX\s*=\s*(\d+)/.exec(ps)[1]), tasks.HABITS_MAX)
  assert.equal(Number(/\$TASK_TEXT_MAX\s*=\s*(\d+)/.exec(ps)[1]), tasks.TASK_TEXT_MAX)
  assert.equal(tasks.TASKS_FILE_MAX, 100)
  assert.equal(tasks.HABITS_MAX, 20)
})

// ---------- privacidade ----------

test('os arquivos novos não usam localStorage nem console, e o host não põe texto de tarefa no log', () => {
  for (const file of ['../../src/lib/tasks.ts', '../../src/lib/tasks-store.ts', '../../src/hooks/use-tasks.ts', '../../src/components/tasks-view.tsx']) {
    const source = read(file).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '') // sem os comentários, que falam do que NÃO se faz
    assert.ok(!/localStorage|sessionStorage|indexedDB/.test(source), `${file}: armazenamento do navegador`)
    assert.ok(!/console\./.test(source), `${file}: console`)
    assert.ok(!/pushNotice|document\.title/.test(source), `${file}: Avisos ou título da janela`)
  }
  const ps = read('../../../host/tasks.ps1')
  const logCalls = ps.split('\n').filter((l) => l.includes('Write-NotchLog'))
  assert.ok(logCalls.length > 0)
  for (const l of logCalls) {
    assert.ok(!/\$_(?!\.Exception\.GetType)/.test(l.replace(/\$_\.Exception\.GetType\(\)\.Name/g, '')), `log com $_: ${l.trim()}`)
    assert.ok(!/Exception\.Message|\$text|\$body|\.text\b|\$raw/.test(l), `log com texto: ${l.trim()}`)
  }
})

// ---------- parte 2: horário com aviso e foco ----------

const NOW2 = at(2026, 12, 29, 10, 0)
const TODAY2 = '2026-12-29'
const timed = (id, text, time, over = {}) => ({ ...task(id, text, TODAY2), time, alertAt: tasks.alertAtFor(time, NOW2), ...over })

test('parseTask: cada formato de hora no começo (14:30, 9:00, 14h30, 14h); "2h estudar" e hora que não existe ficam texto', () => {
  const ok = (input) => {
    const p = tasks.parseTask(input)
    assert.ok(p.ok, input)
    return [p.time, p.text]
  }
  assert.deepEqual(ok('14:30 ligar'), ['14:30', 'ligar'])
  assert.deepEqual(ok('9:00 ligar'), ['09:00', 'ligar'])
  assert.deepEqual(ok('14h30 ligar'), ['14:30', 'ligar'])
  assert.deepEqual(ok('14h ligar'), ['14:00', 'ligar'])
  assert.deepEqual(ok('09h ligar'), ['09:00', 'ligar'])
  assert.deepEqual(ok('  14:30    ligar   para   o dentista '), ['14:30', 'ligar para o dentista'])
  assert.deepEqual(ok('0:05 acordar'), ['00:05', 'acordar'])
  assert.deepEqual(ok('23:59 dormir'), ['23:59', 'dormir'])
  for (const text of ['2h estudar', '9h30 estudar', '25:00 reunião', '14:60 reunião', '24h reunião', 'ligar 14:30', '14:300 x', '1430 x', 'comprar pão']) assert.deepEqual(ok(text), ['', text], text)
  assert.deepEqual(tasks.parseTask('14:30'), { ok: false, issue: 'text' }, 'só a hora: falta o que fazer')
  assert.deepEqual(tasks.parseTask('9h'), { ok: true, text: '9h', time: '' }, '"9h" (uma casa) é texto')
  assert.deepEqual(tasks.parseTask('14h'), { ok: false, issue: 'text' })
  assert.deepEqual(tasks.parseTask('   '), { ok: false, issue: 'empty' })
  assert.deepEqual(tasks.parseTask('14:30 ' + 'a'.repeat(121)), { ok: false, issue: 'long' })
  assert.equal(tasks.parseTask('14:30 ' + 'a'.repeat(120)).ok, true, 'a hora na frente não conta nas 120 letras')
})

test('alertAtFor: hoje na hora marcada se for futuro; hora que já passou (ou o minuto de agora) não avisa e não pula para amanhã', () => {
  assert.equal(tasks.alertAtFor('14:30', NOW2), at(2026, 12, 29, 14, 30))
  assert.equal(tasks.alertAtFor('10:01', NOW2), at(2026, 12, 29, 10, 1))
  assert.equal(tasks.alertAtFor('10:00', NOW2), 0, 'o minuto de agora já passou')
  assert.equal(tasks.alertAtFor('09:00', NOW2), 0)
  assert.equal(tasks.alertAtFor('', NOW2), 0)
  assert.equal(tasks.alertAtFor('25:00', NOW2), 0)
})

test('taskRowText: hora, "já passou", só a hora e o texto sem a hora', () => {
  const row = (text) => tasks.taskRowText(text, NOW2)
  assert.deepEqual(row('14:30 ligar'), { text: '14:30 ligar', body: 'ligar', time: '14:30', passed: false, tooLong: false, needsText: false })
  assert.equal(row('9:00 ligar').passed, true)
  assert.equal(row('9:00 ligar').time, '09:00')
  assert.equal(row('14h30').needsText, true)
  assert.equal(row('14h30').time, '')
  assert.equal(row('14:30 ' + 'a'.repeat(121)).tooLong, true)
  assert.equal(row('comprar pão').passed, false)
  assert.equal(tasks.taskFailureText('noText'), 'Falta o que fazer')
})

test('add e quickAdd: a hora do começo vira horário com aviso; hora passada guarda a hora sem aviso; só a hora recusa', () => {
  const t = setup([ID_A, ID_B, ID_C, ID_D], NOW2)
  t.hostList([])
  assert.deepEqual(t.store.add('14:30 ligar para o dentista'), { ok: true, id: ID_A })
  assert.deepEqual(t.snap().tasks[0], { id: ID_A, text: 'ligar para o dentista', day: TODAY2, time: '14:30', alertAt: at(2026, 12, 29, 14, 30), doneDay: '' })
  t.store.add('09h pagar')
  assert.deepEqual([t.snap().tasks[1].time, t.snap().tasks[1].alertAt], ['09:00', 0], 'já passou: guarda a hora, sem aviso')
  assert.deepEqual(t.store.add('14:30'), { ok: false, reason: 'noText' })
  assert.equal(t.snap().tasks.length, 2)
  let result
  t.store.quickAdd(ID_C, '15h revisar', (r) => (result = r))
  assert.equal(t.snap().tasks[2].time, '15:00')
  assert.equal(t.snap().tasks[2].alertAt, at(2026, 12, 29, 15, 0))
  t.reply(t.lastSave())
  t.reply(t.lastSave()) // a primeira gravação ainda estava no ar: a segunda leva o que mudou no meio
  assert.deepEqual(result, { ok: true })
  t.store.quickAdd(ID_D, '16:00', (r) => (result = r))
  assert.deepEqual(result, { ok: false, reason: 'noText' })
  assert.equal(t.snap().tasks.length, 3)
})

test('edit: a edição abre com a hora; hora nova recalcula, a mesma mantém (soneca inclusive) e tirar a hora tira o aviso', () => {
  const t = setup([ID_A, ID_B], NOW2)
  t.hostList([timed(ID_A, 'ligar', '14:30')])
  assert.equal(tasks.taskInputText(t.snap().tasks[0]), '14:30 ligar')
  assert.equal(tasks.taskInputText(task(ID_B, 'sem hora', TODAY2)), 'sem hora')
  t.store.snooze(ID_A, 15) // 10:15
  assert.equal(t.snap().tasks[0].alertAt, NOW2 + 15 * 60_000)
  t.reply(t.lastSave())
  assert.equal(t.store.edit(ID_A, '14:30 ligar e remarcar'), true)
  assert.equal(t.snap().tasks[0].alertAt, NOW2 + 15 * 60_000, 'a mesma hora mantém a soneca')
  t.reply(t.lastSave())
  assert.equal(t.store.edit(ID_A, '16:00 ligar e remarcar'), true)
  assert.deepEqual([t.snap().tasks[0].time, t.snap().tasks[0].alertAt], ['16:00', at(2026, 12, 29, 16, 0)])
  t.reply(t.lastSave())
  assert.equal(t.store.edit(ID_A, '09:00 ligar e remarcar'), true)
  assert.deepEqual([t.snap().tasks[0].time, t.snap().tasks[0].alertAt], ['09:00', 0], 'hora que já passou: guarda a hora, sem aviso')
  t.reply(t.lastSave())
  assert.equal(t.store.edit(ID_A, '14:30'), false, 'só a hora volta ao texto anterior')
  assert.equal(t.store.edit(ID_A, 'ligar e remarcar'), true)
  assert.deepEqual([t.snap().tasks[0].time, t.snap().tasks[0].alertAt], ['', 0], 'tirar a hora tira o aviso')
})

test('edit: dar hora a uma tarefa "de ontem" traz ela para hoje; sem mexer na hora, ela continua de ontem', () => {
  const t = setup([ID_A], NOW2)
  t.hostList([task(ID_A, 'velha', '2026-12-26'), task(ID_B, 'velha 2', '2026-12-28')])
  assert.equal(t.store.edit(ID_B, 'velha 2 editada'), true)
  assert.equal(t.snap().tasks[1].day, '2026-12-28')
  t.reply(t.lastSave())
  assert.equal(t.store.edit(ID_A, '15:00 velha'), true)
  assert.deepEqual([t.snap().tasks[0].day, t.snap().tasks[0].alertAt], [TODAY2, at(2026, 12, 29, 15, 0)])
})

test('toggle: feita zera o aviso; desmarcar recalcula (hora que passou não volta, tarefa de outro dia não avisa)', () => {
  const t = setup([], NOW2)
  t.hostList([timed(ID_A, 'a', '14:30'), timed(ID_B, 'b', '09:00', { alertAt: 0 }), { ...task(ID_C, 'c', '2026-12-28'), time: '14:30', alertAt: at(2026, 12, 28, 14, 30) }])
  t.store.toggle(ID_A)
  assert.equal(t.snap().tasks[0].alertAt, 0)
  t.reply(t.lastSave())
  t.store.toggle(ID_A)
  assert.equal(t.snap().tasks[0].alertAt, at(2026, 12, 29, 14, 30), 'desmarcar recalcula')
  t.reply(t.lastSave())
  t.store.toggle(ID_B)
  t.reply(t.lastSave())
  t.store.toggle(ID_B)
  assert.equal(t.snap().tasks[1].alertAt, 0, 'a hora passou')
  t.reply(t.lastSave())
  t.store.toggle(ID_C)
  t.reply(t.lastSave())
  t.store.toggle(ID_C)
  assert.equal(t.snap().tasks[2].alertAt, 0, 'de outro dia não avisa')
})

test('aviso: complete risca, snooze muda só o alertAt (a hora fica), dismissAlert zera o aviso e deixa a tarefa', () => {
  const t = setup([], NOW2)
  t.hostList([timed(ID_A, 'a', '14:30'), timed(ID_B, 'b', '15:00'), timed(ID_C, 'c', '16:00')])
  t.store.complete(ID_A)
  assert.deepEqual([t.snap().tasks[0].doneDay, t.snap().tasks[0].alertAt], [TODAY2, 0])
  t.reply(t.lastSave())
  assert.equal(t.store.complete(ID_A), false, 'já feita: não desmarca')
  t.store.snooze(ID_B, 5)
  assert.deepEqual([t.snap().tasks[1].time, t.snap().tasks[1].alertAt], ['15:00', NOW2 + 5 * 60_000])
  t.reply(t.lastSave())
  t.store.dismissAlert(ID_C)
  assert.deepEqual([t.snap().tasks[2].time, t.snap().tasks[2].alertAt, t.snap().tasks[2].doneDay], ['16:00', 0, ''])
  t.reply(t.lastSave())
  assert.equal(t.store.snooze(ID_A, 5), false, 'feita não volta a avisar')
  assert.equal(t.store.dismissAlert(ID_C), false)
})

test('fonte de avisos: só tarefa que ainda vai avisar hoje, com id task: e a mesma referência enquanto nada muda', () => {
  const t = setup([], NOW2)
  const source = createTaskReminderSource(t.store, t.now)
  assert.deepEqual(source.get(), [])
  const empty = source.get()
  t.hostList([timed(ID_A, 'ligar', '14:30'), timed(ID_B, 'sem hora', ''), timed(ID_C, 'feita', '15:00', { doneDay: TODAY2, alertAt: 0 })])
  const list = source.get()
  assert.equal(list.length, 1)
  assert.deepEqual(list[0], { id: 'task:' + ID_A, text: 'ligar', at: at(2026, 12, 29, 14, 30), createdAt: at(2026, 12, 29, 14, 30), snoozed: false, task: true, taskTime: '14:30' })
  assert.equal(source.get(), list, 'a mesma referência')
  assert.ok(source.owns('task:' + ID_A) && !source.owns('abc-123'))
  source.snooze('task:' + ID_A, 15)
  assert.equal(source.get()[0].at, NOW2 + 15 * 60_000)
  assert.equal(source.get()[0].taskTime, '14:30', 'a hora mostrada fica')
  source.done('task:' + ID_A)
  assert.deepEqual(source.get(), [])
  assert.equal(source.get(), source.get(), 'vazio: sempre a mesma lista')
  assert.notEqual(empty, undefined)
  assert.equal(t.snap().tasks[0].doneDay, TODAY2, 'Feito risca a tarefa')
  let calls = 0
  const off = source.subscribe(() => calls++)
  t.store.add('17:00 outra')
  assert.ok(calls > 0)
  off()
})

test('fonte de avisos: tarefa de outro dia e soneca que passa da meia-noite não avisam; ao virar o dia, "de ontem"', () => {
  const late = at(2026, 12, 29, 23, 50)
  const t = setup([], late)
  const source = createTaskReminderSource(t.store, t.now)
  t.hostList([timed(ID_A, 'a', '23:55', { alertAt: at(2026, 12, 29, 23, 55) })])
  assert.equal(source.get().length, 1)
  t.store.snooze(ID_A, 15) // 00:05 de amanhã
  assert.equal(dayKeyOf(t.snap().tasks[0].alertAt), '2026-12-30')
  assert.equal(source.get().length, 0, 'a soneca que atravessa a meia-noite não avisa')
  t.setTime(at(2026, 12, 30, 0, 10))
  assert.equal(source.get().length, 0, 'no dia seguinte a tarefa é "de ontem": nenhum cartão')
  assert.equal(tasks.carriedLabel(t.snap().tasks[0].day, '2026-12-30'), 'de ontem')
  // aviso de ontem que ficou sem resposta (PC desligado) também não aparece hoje
  t.hostList([{ ...task(ID_B, 'b', '2026-12-29'), time: '14:30', alertAt: at(2026, 12, 29, 14, 30) }])
  assert.equal(source.get().length, 0)
})

const dayKeyOf = (ms) => tasks.dayKey(ms)

test('fonte de avisos: PC suspenso na hora, o aviso segue vencido no mesmo dia (o hook mostra ao voltar)', () => {
  const t = setup([], NOW2)
  const source = createTaskReminderSource(t.store, t.now)
  t.hostList([timed(ID_A, 'a', '10:30')])
  t.setTime(at(2026, 12, 29, 16, 0)) // dormiu e voltou à tarde
  const [r] = source.get()
  assert.ok(r && r.at < t.now(), 'vencido, ainda do dia')
  assert.deepEqual(r.id, 'task:' + ID_A)
})

test('taskReminders e lembrete comum na mesma hora: as duas listas se juntam por horário e cada uma fica com o seu id', () => {
  const { mergeReminders } = reminders
  const a = [{ id: 'x1', text: 'revisar', at: at(2026, 12, 29, 14, 30), createdAt: 0, snoozed: false }]
  const b = tasks.taskReminders([timed(ID_A, 'ligar', '14:30'), timed(ID_B, 'cedo', '11:00')], NOW2)
  assert.deepEqual(b.map((r) => r.id), ['task:' + ID_B, 'task:' + ID_A])
  const all = mergeReminders(a, b)
  assert.deepEqual(all.map((r) => r.id), ['task:' + ID_B, 'x1', 'task:' + ID_A])
  assert.equal(mergeReminders(a, []), a, 'sem tarefas a lista dos lembretes volta como veio')
  assert.equal(reminders.cardText(b[0], true), 'Tarefa')
  assert.equal(reminders.cardText(b[0], false), 'cedo')
  assert.equal(reminders.cardText(a[0], true), 'Lembrete')
})

test('nextTask com horário: a que tem hora ainda à frente (a mais cedo); senão a primeira pendente; hora de outro dia não conta', () => {
  const list = [task(ID_A, 'primeira', TODAY2), timed(ID_B, 'depois', '15:00'), timed(ID_C, 'antes', '11:00'), { ...task(ID_D, 'velha com hora', '2026-12-28'), time: '23:00' }]
  assert.equal(tasks.nextTask(list, TODAY2, NOW2)?.id, ID_C)
  assert.equal(tasks.nextTask(list, TODAY2, at(2026, 12, 29, 12, 0))?.id, ID_B)
  assert.equal(tasks.nextTask(list, TODAY2, at(2026, 12, 29, 16, 0))?.id, ID_A, 'sem hora à frente: a primeira pendente')
  assert.equal(tasks.nextTask(list, TODAY2)?.id, ID_A, 'sem relógio: como na parte 1')
  assert.equal(tasks.nextTaskLabel(list, TODAY2, NOW2), '11:00 antes')
  assert.equal(tasks.nextTaskLabel(list, TODAY2, at(2026, 12, 29, 16, 0)), 'primeira')
  assert.equal(tasks.nextTaskLabel([], TODAY2, NOW2), null)
})

test('foco: o id da tarefa vai no estado, vale pelo ciclo e foco antigo sem tarefa continua igual', async () => {
  const f = await import('../../src/lib/focus-cycle.ts')
  const work = f.newFocus(25, 5, NOW2, ID_A)
  assert.equal(work.task, ID_A)
  assert.equal(f.newFocus(25, 5, NOW2).task, undefined)
  assert.ok(!('task' in f.newFocus(25, 5, NOW2)), 'sem tarefa não grava a chave')
  assert.equal(f.extendFocus(work, 5, NOW2 + 60_000).task, ID_A, '"+5 min" mantém a tarefa')
  const brk = f.stepFocus(work, work.end).state
  assert.equal(brk.phase, 'break')
  assert.equal(brk.task, ID_A, 'a pausa guarda a tarefa; "Começar foco" volta com ela')
  const raw = JSON.stringify(work)
  assert.deepEqual(f.loadFocus(raw, null, NOW2), work)
  for (const bad of [42, null, '', 'texto da tarefa', 'ABCDEF0123456789', ID_A + 'a']) {
    const loaded = f.loadFocus(JSON.stringify({ ...work, task: bad }), null, NOW2)
    assert.ok(loaded && !('task' in loaded), 'task ' + JSON.stringify(bad))
  }
  const { task: _drop, ...old } = work
  assert.deepEqual(f.loadFocus(JSON.stringify(old), null, NOW2), old, 'foco antigo sem task')
})

test('focus-store: startFocus com o id da tarefa guarda só o id', async () => {
  const disk = new Map()
  globalThis.localStorage = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, String(v)), removeItem: (k) => void disk.delete(k) }
  const store = await import('../../src/lib/focus-store.ts')
  store.startFocus(25, 5, NOW2, ID_A)
  assert.equal(store.getFocus().task, ID_A)
  const saved = [...disk.values()].join('|')
  assert.ok(saved.includes(ID_A) && !saved.includes('ligar'), 'só o id vai ao disco')
  store.startFocus(50, 10, NOW2)
  assert.equal(store.getFocus().task, undefined, 'o foco novo toma o lugar do outro')
  store.stopFocus()
})

test('código da parte 2: hook com uma fonte só, sino sem o texto, foco só com o id, nada de armazenamento nem console nos arquivos novos', () => {
  const hook = read('../../src/hooks/use-reminders.ts')
  assert.equal((hook.match(/window\.setTimeout\(check/g) ?? []).length, 1, 'um setTimeout de conferência')
  assert.match(hook, /useReminders\(game: boolean, source: ReminderSource\)/)
  assert.match(hook, /source\.owns\(id\)/)
  assert.match(hook, /Tarefa das/)
  assert.match(hook, /Veja na lista de hoje/)
  const bellLine = hook.slice(hook.indexOf('if (r.task) pushNotice'), hook.indexOf('else pushNotice'))
  assert.doesNotMatch(bellLine, /r\.text/, 'o sino da tarefa não leva o texto')
  assert.match(read('../../src/components/notch.tsx'), /useReminders\(game, taskReminders\)/)
  const view = read('../../src/components/tasks-view.tsx')
  assert.match(view, /startFocus\(durations\.minutes, durations\.breakMinutes, undefined, task\.id\)/)
  assert.match(view, /FocusCountdown/)
  assert.match(view, /Parar/)
  const peek = read('../../src/components/reminder-peek.tsx')
  assert.match(peek, /cardText\(reminder, discreet\)/)
  const focusFiles = ['../../src/components/focus-peek.tsx', '../../src/lib/focus-cycle.ts', '../../src/lib/focus-store.ts']
  for (const file of focusFiles) assert.doesNotMatch(read(file).replace(/\/\/.*$/gm, ''), /\.text\b|taskText/, file + ': o texto da tarefa não entra no foco')
  assert.match(read('../../src/lib/focus-cycle.ts'), /task\?: string/)
})
