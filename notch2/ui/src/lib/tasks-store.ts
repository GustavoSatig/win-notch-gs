// Lista de hoje na memória da interface: as tarefas, os hábitos (só guardados), a gravação da lista inteira, a confirmação do host e as repetições.
// Plano: docs/planos/lista-hoje.md §2 e §4.5. O texto fica só aqui, na memória: nunca em localStorage, log, Avisos ou celular.
// O store é um módulo sem React nem ponte: `send`, o relógio e os timers entram por `deps`, para o teste rodar com tudo falso (tools/testes/tarefas.test.mjs).
// Cada ação muda a memória e grava na hora (uma gravação por vez; o que mudar no meio vai na seguinte). hooks/use-tasks.ts liga este store ao React e à ponte.
import type { HostMessage, UiMessage } from '../contracts/messages'
import {
  cleanTaskText,
  dayKey,
  isListFull,
  isTaskTextOk,
  newTaskId,
  parseTasksMessage,
  pruneTasks,
  TASK_TEXT_MAX,
  visibleTasks,
  type HabitItem,
  type TaskItem,
  type TasksFailure,
  type TasksStatus,
} from './tasks'

/** Sem resposta do host em 2 s = falhou */
export const REPLY_WAIT_MS = 2000
/** Falha de gravação (io ou sem resposta): repete em 5 s, até 3 vezes; ação nova recomeça a conta */
export const RETRY_MS = 5000
export const RETRIES_MAX = 3

export interface TasksDeps {
  send: (message: UiMessage) => void
  now: () => number
  /** agenda `fn` daqui a `ms` e devolve o que o `cancel` entende */
  after: (fn: () => void, ms: number) => unknown
  cancel: (handle: unknown) => void
  newId?: () => string
}

export interface TasksSnapshot {
  /** a lista do host já chegou (ok ou não) */
  loaded: boolean
  /** o host não conseguiu ler o arquivo (preso) e ainda não há lista: a tela mostra "Não deu para ler a lista", nunca o vazio, e nada grava */
  failed: boolean
  /** na ordem da tela (inclusive as feitas de ontem, que `visibleTasks` esconde) */
  tasks: TaskItem[]
  /** preservados como vieram (a tela de hábitos é da parte 3) */
  habits: HabitItem[]
  status: TasksStatus
}

export type AddResult = { ok: true; id: string } | { ok: false; reason: 'empty' | 'long' | 'full' | 'notReady' }
export type QuickResult = { ok: true } | { ok: false; reason: 'empty' | 'long' | 'full' | TasksFailure }

interface Waiter {
  id: string
  done?: (result: QuickResult) => void
  timer?: unknown
}

export function createTasksStore(deps: TasksDeps) {
  const listeners = new Set<() => void>()
  const waiters = new Set<Waiter>()
  let tasks: TaskItem[] = []
  let habits: HabitItem[] = []
  /** a lista do host já chegou ok pelo menos uma vez (só então as ações gravam) */
  let ready = false
  let loaded = false
  let failed = false
  /** há mudança local que o host ainda não confirmou */
  let dirty = false
  let inflight: { seq: number; ids: Set<string> } | null = null
  let tWait: unknown
  let tRetry: unknown
  let retries = 0
  let status: TasksStatus = 'idle'
  let seqCounter = 0
  let snapshot: TasksSnapshot | null = null

  const makeId = deps.newId ?? (() => newTaskId())
  const today = () => dayKey(deps.now())

  function emit() {
    snapshot = null
    for (const listener of listeners) listener()
  }

  const clearWait = () => {
    if (tWait !== undefined) deps.cancel(tWait)
    tWait = undefined
  }
  const clearRetry = () => {
    if (tRetry !== undefined) deps.cancel(tRetry)
    tRetry = undefined
  }

  function settleWaiters(ids: ReadonlySet<string>, result: QuickResult) {
    for (const w of [...waiters]) {
      if (!ids.has(w.id)) continue
      waiters.delete(w)
      if (w.timer !== undefined) deps.cancel(w.timer)
      const fn = w.done
      w.done = undefined
      fn?.(result)
    }
  }

  // ---------- gravar ----------
  /** Manda a lista inteira, se há o que mandar e nenhuma gravação no ar */
  function pump() {
    if (inflight || !dirty || !ready) return
    clearRetry()
    const pruned = pruneTasks(tasks, today())
    if (pruned.length !== tasks.length) {
      tasks = pruned
      emit()
    }
    const seq = ++seqCounter
    inflight = { seq, ids: new Set(tasks.map((t) => t.id)) }
    dirty = false
    deps.send({ type: 'tasksSave', seq, tasks, habits })
    clearWait()
    tWait = deps.after(() => onTimeout(seq), REPLY_WAIT_MS)
  }

  function scheduleRetry() {
    retries++
    if (retries > RETRIES_MAX) {
      status = 'failed'
    } else {
      status = 'retrying'
      clearRetry()
      tRetry = deps.after(() => {
        tRetry = undefined
        pump()
      }, RETRY_MS)
    }
    emit()
  }

  function onTimeout(seq: number) {
    if (inflight?.seq !== seq) return
    tWait = undefined
    inflight = null
    dirty = true
    scheduleRetry()
  }

  function onResult(message: Extract<HostMessage, { type: 'tasksResult' }>) {
    if (!inflight || inflight.seq !== message.seq) return // resposta antiga
    const sent = inflight
    inflight = null
    clearWait()
    if (message.ok) {
      retries = 0
      status = 'idle'
      settleWaiters(sent.ids, { ok: true })
      pump() // o que mudou no meio do caminho vai agora
      emit()
      return
    }
    dirty = true
    if (message.reason === 'io') {
      scheduleRetry()
      return
    }
    status = 'failed'
    settleWaiters(sent.ids, { ok: false, reason: 'invalid' })
    emit()
  }

  /** Toda ação passa por aqui: sem lista carregada (ou com falha de leitura) nada muda e nada grava */
  function change(mutate: () => boolean): boolean {
    if (!ready || failed) return false
    if (!mutate()) return false
    dirty = true
    retries = 0
    clearRetry()
    if (status !== 'idle') status = 'idle'
    emit()
    pump()
    return true
  }

  // ---------- ações da tela ----------
  /** Cria no fim da lista. Texto limpo (espaços juntos, uma linha) */
  function add(text: string): AddResult {
    const clean = cleanTaskText(text)
    if (!clean) return { ok: false, reason: 'empty' }
    if (clean.length > TASK_TEXT_MAX) return { ok: false, reason: 'long' }
    if (!ready || failed) return { ok: false, reason: 'notReady' }
    if (isListFull(tasks, today())) return { ok: false, reason: 'full' }
    const id = makeId()
    change(() => {
      tasks = [...tasks, { id, text: clean, day: today(), time: '', alertAt: 0, doneDay: '' }]
      return true
    })
    return { ok: true, id }
  }

  /** A caixinha: feita hoje ou de volta a não feita */
  function toggle(id: string): boolean {
    return change(() => {
      const item = tasks.find((t) => t.id === id)
      if (!item) return false
      const doneDay = item.doneDay === '' ? today() : ''
      tasks = tasks.map((t) => (t.id === id ? { ...t, doneDay } : t))
      return true
    })
  }

  /** Troca o texto. Vazio ou grande demais não muda nada (a tela volta ao texto anterior); `time` e `alertAt` ficam como vieram */
  function edit(id: string, text: string): boolean {
    const clean = cleanTaskText(text)
    if (!isTaskTextOk(clean)) return false
    return change(() => {
      const item = tasks.find((t) => t.id === id)
      if (!item || item.text === clean) return false
      tasks = tasks.map((t) => (t.id === id ? { ...t, text: clean } : t))
      return true
    })
  }

  function remove(id: string): boolean {
    return change(() => {
      if (!tasks.some((t) => t.id === id)) return false
      tasks = tasks.filter((t) => t.id !== id)
      return true
    })
  }

  /** "Subir": troca de lugar com a tarefa que aparece logo acima (as escondidas não contam) */
  function up(id: string): boolean {
    return change(() => {
      const shown = visibleTasks(tasks, today())
      const at = shown.findIndex((t) => t.id === id)
      if (at <= 0) return false
      const above = shown[at - 1].id
      const next = [...tasks]
      const a = next.findIndex((t) => t.id === id)
      const b = next.findIndex((t) => t.id === above)
      ;[next[a], next[b]] = [next[b], next[a]]
      tasks = next
      return true
    })
  }

  // ---------- anotar pela busca ----------
  /**
   * "> tarefa texto" + Enter: põe a tarefa na lista (ou repete a mesma, com o mesmo id, sem duplicar) e avisa quando o host confirmar.
   * Sem resposta em 2 s avisa falha, mas a tarefa já está na lista e o store segue tentando; uma confirmação tardia ainda vale
   */
  function quickAdd(id: string, text: string, done: (result: QuickResult) => void): () => void {
    const clean = cleanTaskText(text)
    const fail = (reason: Extract<QuickResult, { ok: false }>['reason']) => {
      done({ ok: false, reason })
      return () => {}
    }
    if (!clean) return fail('empty')
    if (clean.length > TASK_TEXT_MAX) return fail('long')
    if (!ready || failed) {
      if (!loaded || failed) deps.send({ type: 'tasks' })
      return fail('io')
    }
    const exists = tasks.some((t) => t.id === id)
    if (!exists && isListFull(tasks, today())) return fail('full')
    const waiter: Waiter = { id, done }
    waiter.timer = deps.after(() => {
      waiter.timer = undefined
      waiters.delete(waiter)
      const fn = waiter.done
      waiter.done = undefined
      fn?.({ ok: false, reason: 'io' })
    }, REPLY_WAIT_MS)
    waiters.add(waiter)
    if (!exists) {
      change(() => {
        tasks = [...tasks, { id, text: clean, day: today(), time: '', alertAt: 0, doneDay: '' }]
        return true
      })
    } else if (dirty) {
      // segundo Enter com a mesma tarefa: tenta já, sem esperar a repetição
      retries = 0
      clearRetry()
      status = 'idle'
      emit()
      pump()
    } else if (!inflight) {
      settleWaiters(new Set([id]), { ok: true }) // já gravada e confirmada
    }
    return () => {
      waiter.done = undefined // quem pediu saiu de cena: a gravação segue, sem avisar ninguém
    }
  }

  /** [Tentar de novo] do topo: recomeça a conta e manda já */
  function retry() {
    if (!ready || failed) {
      deps.send({ type: 'tasks' })
      return
    }
    retries = 0
    clearRetry()
    status = 'idle'
    dirty = true
    emit()
    pump()
  }

  /** A janela vai sumir (ocultar, fechar): o que estiver esperando uma repetição vai agora */
  function flushNow() {
    if (dirty && !inflight) pump()
  }

  // ---------- do host ----------
  function onTasks(message: Extract<HostMessage, { type: 'tasks' }>) {
    loaded = true
    if (!message.ok) {
      if (!ready) failed = true // com lista boa na memória, a falha de agora não a apaga
      emit()
      return
    }
    if (dirty || inflight) return // mudança local ainda não confirmada vale mais que a lista do host
    const parsed = parseTasksMessage(message.tasks, message.habits)
    tasks = parsed.tasks
    habits = parsed.habits
    ready = true
    failed = false
    emit()
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    getSnapshot(): TasksSnapshot {
      if (!snapshot) snapshot = { loaded, failed, tasks, habits, status }
      return snapshot
    },
    onHostMessage(message: HostMessage) {
      if (message.type === 'tasks') onTasks(message)
      else if (message.type === 'tasksResult') onResult(message)
    },
    /** Pede a lista ao host (de novo, no "Tentar de novo" e ao abrir a tela) */
    load() {
      deps.send({ type: 'tasks' })
    },
    add,
    toggle,
    edit,
    remove,
    up,
    quickAdd,
    retry,
    flushNow,
  }
}

export type TasksStore = ReturnType<typeof createTasksStore>
