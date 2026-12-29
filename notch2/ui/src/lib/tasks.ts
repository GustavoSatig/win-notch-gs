// Lista de hoje: tarefas (partes puras: limites, dia local, virada do dia, poda, comando da busca e validação da lista). Plano: docs/planos/lista-hoje.md §2 a §4
// O texto de uma tarefa nunca vai para log, localStorage, Avisos nem celular: aqui não há nada disso. O store fica em tasks-store.ts
import { isNoteId, newNoteId } from './notes'
import { argsAfter } from './reminders'

/** Tarefas à vista (não feitas mais as feitas hoje) e hábitos no máximo, e letras por texto (o host usa os mesmos números: host/tasks.ps1) */
export const TASKS_SHOWN_MAX = 50
export const TASKS_FILE_MAX = 100
export const HABITS_MAX = 20
export const TASK_TEXT_MAX = 120

/** Uma tarefa como o host entrega. `time` e `alertAt` já existem no arquivo; a tela só os usa na parte 2 */
export interface TaskItem {
  id: string
  /** 1 a 120, aparado, uma linha */
  text: string
  /** 'AAAA-MM-DD' local: o dia em que entrou na lista */
  day: string
  /** 'HH:MM' ou '' */
  time: string
  /** ms do próximo aviso; 0 = nenhum */
  alertAt: number
  /** 'AAAA-MM-DD' em que foi feita, ou '' = não feita */
  doneDay: string
}

/** Um hábito como o host entrega. A tela só o usa na parte 3; a parte 1 só o preserva */
export interface HabitItem {
  id: string
  text: string
  /** máscara 1 a 127; bit 0 = domingo (getDay) */
  days: number
  /** último dia marcado, ou '' */
  last: string
  /** sequência até `last` */
  streak: number
  /** só para desmarcar hoje */
  prevLast: string
  prevStreak: number
}

/** Por que o host recusou */
export type TasksFailure = 'invalid' | 'io'

/** Id novo: 16 hexadecimais minúsculos, o mesmo formato das notas */
export const newTaskId = newNoteId
export const isTaskId = isNoteId

const DAY = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

const isDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value)

const pad = (n: number): string => String(n).padStart(2, '0')

/** O dia local de um instante, como texto 'AAAA-MM-DD' (não é hora: o dia fica gravado como texto, para o fuso não mexer nele) */
export function dayKey(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const partsUtc = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Quantos dias de `a` até `b` (b depois de a = positivo). Conta pelas partes do texto, sem hora de verão no meio */
export function dayDiff(a: string, b: string): number {
  return Math.round((partsUtc(b) - partsUtc(a)) / 86_400_000)
}

/** O dia `days` dias depois (ou antes, se negativo) de `day` */
export function dayShift(day: string, days: number): string {
  const d = new Date(partsUtc(day) + days * 86_400_000)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** Junta espaços e tira quebras e tabs: a tarefa é uma linha só */
export const cleanTaskText = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** O texto limpo vale como tarefa (não vazio e até 120 letras)? */
export const isTaskTextOk = (clean: string): boolean => clean.length > 0 && clean.length <= TASK_TEXT_MAX

/**
 * O que aparece hoje: toda tarefa não feita (de qualquer dia) e a feita com `doneDay >= hoje`. A ordem é a da lista.
 * Relógio que voltou: `doneDay` maior que hoje conta como hoje, e nada some
 */
export const visibleTasks = (tasks: readonly TaskItem[], today: string): TaskItem[] => tasks.filter((t) => t.doneDay === '' || t.doneDay >= today)

/** O contador "2 de 7": feitas e total entre as que aparecem */
export function dayCount(tasks: readonly TaskItem[], today: string): { done: number; total: number } {
  const shown = visibleTasks(tasks, today)
  return { done: shown.filter((t) => t.doneDay !== '').length, total: shown.length }
}

/** "de ontem" ou "de 26/12" para a tarefa que veio de outro dia; '' para a de hoje (ou de dia que ainda vai chegar) */
export function carriedLabel(day: string, today: string): string {
  const diff = dayDiff(day, today)
  if (diff <= 0) return ''
  if (diff === 1) return 'de ontem'
  return `de ${day.slice(8, 10)}/${day.slice(5, 7)}`
}

/** A próxima tarefa a fazer (a primeira que aparece e não está feita), ou null */
export function nextTask(tasks: readonly TaskItem[], today: string): TaskItem | null {
  return visibleTasks(tasks, today).find((t) => t.doneDay === '') ?? null
}

/** O que cabe na lista à vista? Lista cheia recusa nova tarefa */
export const isListFull = (tasks: readonly TaskItem[], today: string): boolean => visibleTasks(tasks, today).length >= TASKS_SHOWN_MAX

/**
 * A poda que a interface faz a cada gravação: saem as feitas com `doneDay` anterior a ontem (a de ontem fica um dia a mais) e,
 * se ainda passar de 100, as feitas mais antigas. Tarefa não feita nunca sai
 */
export function pruneTasks(tasks: readonly TaskItem[], today: string): TaskItem[] {
  const yesterday = dayShift(today, -1)
  let kept = tasks.filter((t) => t.doneDay === '' || t.doneDay >= yesterday)
  if (kept.length > TASKS_FILE_MAX) {
    const done = kept.filter((t) => t.doneDay !== '').sort((a, b) => (a.doneDay < b.doneDay ? -1 : a.doneDay > b.doneDay ? 1 : 0))
    const drop = new Set(done.slice(0, kept.length - TASKS_FILE_MAX).map((t) => t.id))
    kept = kept.filter((t) => !drop.has(t.id))
  }
  return kept
}

const finite = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

function parseTask(entry: unknown): TaskItem | null {
  const t = entry as Partial<TaskItem> | null
  if (typeof t !== 'object' || t === null || !isTaskId(t.id) || typeof t.text !== 'string' || !isTaskTextOk(t.text) || !isDay(t.day)) return null
  const time = typeof t.time === 'string' && TIME.test(t.time) ? t.time : ''
  const doneDay = isDay(t.doneDay) ? t.doneDay : ''
  return { id: t.id, text: t.text, day: t.day, time, alertAt: Math.max(0, Math.trunc(finite(t.alertAt))), doneDay }
}

function parseHabit(entry: unknown): HabitItem | null {
  const h = entry as Partial<HabitItem> | null
  if (typeof h !== 'object' || h === null || !isTaskId(h.id) || typeof h.text !== 'string' || !isTaskTextOk(h.text)) return null
  const days = Math.trunc(finite(h.days))
  if (days < 1 || days > 127) return null
  const count = (value: unknown) => Math.max(0, Math.trunc(finite(value)))
  return { id: h.id, text: h.text, days, last: isDay(h.last) ? h.last : '', streak: count(h.streak), prevLast: isDay(h.prevLast) ? h.prevLast : '', prevStreak: count(h.prevStreak) }
}

/** Valida a lista que veio do host: item torto sai e id repetido (entre tarefas e hábitos) fica o primeiro. A ordem é a do host */
export function parseTasksMessage(rawTasks: unknown, rawHabits: unknown): { tasks: TaskItem[]; habits: HabitItem[] } {
  const seen = new Set<string>()
  const tasks: TaskItem[] = []
  const habits: HabitItem[] = []
  if (Array.isArray(rawTasks)) {
    for (const entry of rawTasks as unknown[]) {
      const item = parseTask(entry)
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      tasks.push(item)
    }
  }
  if (Array.isArray(rawHabits)) {
    for (const entry of rawHabits as unknown[]) {
      const item = parseHabit(entry)
      if (!item || seen.has(item.id)) continue
      seen.add(item.id)
      habits.push(item)
    }
  }
  return { tasks, habits }
}

/**
 * Reconhece o começo "tarefa" ou "hoje" do que foi digitado depois do ">" e devolve o texto que vem depois; outro começo, ou nada depois, null.
 * Assim `>tarefa` sozinho ainda lista os comandos (inclusive "Gerenciador de tarefas"); "tarefas" e "hojeou" não casam
 */
export function taskArgs(commandText: string): string | null {
  const rest = argsAfter(commandText, /^\s*(tarefa|hoje)(?=\s|$)/)
  return rest ? rest : null
}

/** O que a linha da busca mostra para o texto digitado depois de "tarefa": o texto a guardar (aparado e numa linha) ou o excesso */
export function taskRowText(args: string): { text: string; tooLong: boolean } {
  const text = cleanTaskText(args)
  return { text, tooLong: text.length > TASK_TEXT_MAX }
}

/** Texto do motivo, na linha da busca */
export function taskFailureText(reason: TasksFailure | 'long' | 'full' | ''): string {
  if (reason === 'full') return `Já são ${TASKS_SHOWN_MAX}: conclua ou apague alguma`
  if (reason === 'long') return `Passou de ${TASK_TEXT_MAX} letras`
  return 'Não deu para guardar. Tente de novo'
}

/** O que o topo da tela Hoje diz do estado da gravação; '' = nada */
export type TasksStatus = 'idle' | 'retrying' | 'failed'

export function tasksStatusText(status: TasksStatus): string {
  if (status === 'retrying') return 'Não salvou. Tentando de novo…'
  if (status === 'failed') return 'Não deu para salvar'
  return ''
}
