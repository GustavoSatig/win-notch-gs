// Lista de hoje: hábitos com sequência (partes puras: dias previstos, sequência, marcar e desmarcar, "fiz ontem", textos, contador e comando da busca).
// Plano: docs/planos/lista-hoje.md §6. O texto de um hábito nunca vai para log, localStorage, Avisos nem celular: aqui não há nada disso. O store fica em tasks-store.ts
// A virada do dia é conta, não evento: tudo aqui recebe o dia de hoje (texto 'AAAA-MM-DD' local) e calcula
import { argsAfter } from './reminders'
import { cleanTaskText, dayCount, dayDiff, dayShift, HABITS_MAX, taskFailureText, TASK_TEXT_MAX, type HabitItem, type TaskItem, type TasksFailure } from './tasks'

/** Todos os dias: os sete bits ligados (bit 0 = domingo, como o getDay) */
export const ALL_DAYS = 127

/** Dias da semana por getDay (0 = domingo): curto para a lista e inicial para os botões */
const SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const
export const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const
export const DAY_INITIALS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'] as const

/** Quantos dias o "fiz ontem" alcança para trás */
export const LATE_DAYS_MAX = 3

/** O dia da semana (0 = domingo) de um dia 'AAAA-MM-DD', pelas partes do texto (sem fuso nem hora de verão no meio) */
export function weekdayOf(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

/** O dia da semana de `day` está na máscara? */
export const isDue = (habit: Pick<HabitItem, 'days'>, day: string): boolean => ((habit.days >> weekdayOf(day)) & 1) === 1

/** O dia previsto anterior a `day` (nunca o próprio `day`). Máscara torta (0) cai para o dia anterior */
export function prevDue(habit: Pick<HabitItem, 'days'>, day: string): string {
  for (let back = 1; back <= 7; back++) {
    const candidate = dayShift(day, -back)
    if (isDue(habit, candidate)) return candidate
  }
  return dayShift(day, -1)
}

/** Marcado hoje? Relógio que voltou: `last` maior que hoje conta como hoje */
export const isDoneToday = (habit: Pick<HabitItem, 'last'>, today: string): boolean => habit.last !== '' && habit.last >= today

/**
 * A sequência que vale hoje. Marcado hoje: a gravada. Senão, ainda vale se o último dia previsto antes de hoje foi marcado (hoje ainda dá tempo);
 * se um dia previsto ficou sem marca, a sequência quebrou (mesmo com o PC desligado). Dia não previsto não quebra nada
 */
export function streakNow(habit: HabitItem, today: string): number {
  if (habit.last === '') return 0
  if (habit.last >= today) return habit.streak
  return habit.last >= prevDue(habit, today) ? habit.streak : 0
}

/**
 * Marca o dia: guarda o estado anterior em `prev*` (para desmarcar) e soma 1 se o último dia previsto antes de `day` estava marcado, senão recomeça em 1.
 * Dia já marcado (ou depois dele) não muda nada
 */
export function markHabit(habit: HabitItem, day: string): HabitItem {
  if (habit.last !== '' && habit.last >= day) return habit
  const alive = habit.last !== '' && habit.last >= prevDue(habit, day)
  return { ...habit, prevLast: habit.last, prevStreak: habit.streak, last: day, streak: alive ? habit.streak + 1 : 1 }
}

/** Desmarca hoje: volta ao estado de antes da marca. Só vale para a marca de hoje */
export function unmarkHabit(habit: HabitItem, today: string): HabitItem {
  if (!isDoneToday(habit, today)) return habit
  return { ...habit, last: habit.prevLast, streak: habit.prevStreak, prevLast: '', prevStreak: 0 }
}

/**
 * O "fiz ontem": se só o último dia previsto ficou sem marca, foi há no máximo 3 dias e havia sequência viva até o dia anterior a ele,
 * devolve esse dia (e o nome: "ontem" ou "sexta"); clicar marca aquele dia. Marcado hoje, sem sequência ou com mais de um dia perdido: null
 */
export function lateDay(habit: HabitItem, today: string): { day: string; label: string } | null {
  if (habit.streak <= 0 || habit.last === '' || habit.last >= today) return null
  const late = prevDue(habit, today)
  if (habit.last >= late) return null // nada ficou sem marca
  if (dayDiff(late, today) > LATE_DAYS_MAX) return null
  if (habit.last < prevDue(habit, late)) return null // a sequência já tinha quebrado antes
  return { day: late, label: dayDiff(late, today) === 1 ? 'ontem' : DAY_NAMES[weekdayOf(late)] }
}

/** O texto do botão: "fiz ontem" ou "fiz sexta" */
export const lateText = (late: { label: string }): string => `fiz ${late.label}`

/** "1 dia", "5 dias seguidos"; se não for todo dia, "1 vez", "5 vezes seguidas"; sequência zero, nada */
export function streakText(habit: HabitItem, today: string): string {
  const n = streakNow(habit, today)
  if (n <= 0) return ''
  const daily = habit.days === ALL_DAYS
  if (n === 1) return daily ? '1 dia' : '1 vez'
  return daily ? `${n} dias seguidos` : `${n} vezes seguidas`
}

/** Os dias do hábito por extenso curto: "todo dia", "seg a sex", "ter, qui", "sáb, dom" (a semana começa na segunda) */
export function daysText(days: number): string {
  const mask = days & ALL_DAYS
  if (mask === ALL_DAYS) return 'todo dia'
  const order = [1, 2, 3, 4, 5, 6, 0] // segunda a domingo
  const on = order.filter((d) => ((mask >> d) & 1) === 1)
  const parts: string[] = []
  let i = 0
  while (i < on.length) {
    let j = i
    while (j + 1 < on.length && order.indexOf(on[j + 1]) === order.indexOf(on[j]) + 1) j++
    if (j - i >= 2) parts.push(`${SHORT[on[i]]} a ${SHORT[on[j]]}`)
    else for (let k = i; k <= j; k++) parts.push(SHORT[on[k]])
    i = j + 1
  }
  return parts.join(', ')
}

/** Liga ou desliga um dia (0 = domingo) da máscara; não deixa a máscara ficar sem nenhum dia */
export function toggleDay(days: number, weekday: number): number {
  const next = (days ^ (1 << weekday)) & ALL_DAYS
  return next === 0 ? days : next
}

/** Os hábitos que aparecem em cima: os previstos para hoje primeiro, os outros depois (a ordem de cada grupo é a da lista) */
export function sortHabits(habits: readonly HabitItem[], today: string): HabitItem[] {
  return [...habits.filter((h) => isDue(h, today)), ...habits.filter((h) => !isDue(h, today))]
}

/** O contador "2 de 7": tarefas à vista mais hábitos previstos para hoje; feitas e total (o mesmo número no cartão "Hoje" e na tela) */
export function listCount(tasks: readonly TaskItem[], habits: readonly HabitItem[], today: string): { done: number; total: number } {
  const t = dayCount(tasks, today)
  const due = habits.filter((h) => isDue(h, today))
  return { done: t.done + due.filter((h) => isDoneToday(h, today)).length, total: t.total + due.length }
}

/** A lista de hábitos está cheia? Cheia recusa novo e a conversão de tarefa */
export const isHabitsFull = (habits: readonly HabitItem[]): boolean => habits.length >= HABITS_MAX

/** O hábito que nasce de uma tarefa: todo dia, sem horário nem aviso. Feita hoje: nasce marcada, com sequência 1. Usa o mesmo id (a tarefa sai da lista na mesma gravação) */
export function habitFromTask(task: Pick<TaskItem, 'id' | 'text' | 'doneDay'>, today: string): HabitItem {
  const done = task.doneDay !== '' && task.doneDay >= today
  return { id: task.id, text: task.text, days: ALL_DAYS, last: done ? today : '', streak: done ? 1 : 0, prevLast: '', prevStreak: 0 }
}

/** Hábito novo: todo dia, sem sequência */
export const newHabit = (id: string, text: string): HabitItem => ({ id, text, days: ALL_DAYS, last: '', streak: 0, prevLast: '', prevStreak: 0 })

/** Reconhece o começo "habito" (com ou sem acento) do que foi digitado depois do ">" e devolve o texto que vem depois; outro começo, ou nada depois, null */
export function habitArgs(commandText: string): string | null {
  const rest = argsAfter(commandText, /^\s*(habito)(?=\s|$)/)
  return rest ? rest : null
}

/** O que a linha da busca mostra para o texto digitado depois de "habito": o texto limpo e se passou das 120 letras */
export function habitRowText(args: string): { text: string; tooLong: boolean } {
  const text = cleanTaskText(args)
  return { text, tooLong: text.length > TASK_TEXT_MAX }
}

/** Texto do motivo do hábito, na linha da busca */
export function habitFailureText(reason: TasksFailure | 'long' | 'full' | 'noText' | ''): string {
  if (reason === 'full') return `Já são ${HABITS_MAX} hábitos: apague algum`
  return taskFailureText(reason)
}
