// Notas rápidas na memória da interface: a lista, o que está sendo digitado, a espera de 500 ms antes de gravar, a confirmação do host e as repetições.
// Plano: docs/planos/notas-rapidas.md §3 e §6 (passo 4). O texto fica só aqui, na memória: nunca em localStorage, log, Avisos ou celular.
// O store é um módulo sem React nem ponte: `send`, o relógio e os timers entram por `deps`, para o teste rodar com tudo falso (tools/testes/notas.test.mjs).
// O timer mora aqui, e não no componente, para o painel poder fechar no meio da digitação sem perder nada. hooks/use-notes.ts liga este store ao React e à ponte.
import type { HostMessage, UiMessage } from '../contracts/messages'
import { isBlank, newNoteId, NOTE_TEXT_MAX, NOTES_MAX, parseNotes, type NoteFailure, type NoteStatus } from './notes'

/** Depois da última tecla, grava em 500 ms */
export const SAVE_DELAY_MS = 500
/** Sem resposta do host em 2 s = falhou */
export const REPLY_WAIT_MS = 2000
/** Falha de gravação (io ou sem resposta): repete em 5 s, até 3 vezes; tecla nova recomeça a conta */
export const RETRY_MS = 5000
export const RETRIES_MAX = 3
/** "Salvando…" só aparece se passar disto; "Salvo" fica por SAVED_SHOW_MS */
export const SLOW_MS = 400
export const SAVED_SHOW_MS = 1500

export interface NotesDeps {
  send: (message: UiMessage) => void
  now: () => number
  /** agenda `fn` daqui a `ms` e devolve o que o `cancel` entende */
  after: (fn: () => void, ms: number) => unknown
  cancel: (handle: unknown) => void
  newId?: () => string
}

/** Uma nota como a tela a vê */
export interface NoteRow {
  id: string
  /** o texto que está no campo (pode estar à frente do que o host guardou) */
  text: string
  created: number
  updated: number
  status: NoteStatus
  /** o host ainda não confirmou nenhuma gravação desta nota */
  fresh: boolean
}

export interface NotesSnapshot {
  /** a lista do host já chegou (ok ou não) */
  loaded: boolean
  /** o host não conseguiu ler o arquivo (preso): a tela mostra "Não deu para ler as notas", nunca o vazio */
  failed: boolean
  /** as notas da lista (mais recente primeiro; a ordem só se refaz ao sair do campo) */
  rows: NoteRow[]
  /** todas, inclusive o rascunho em branco de "Nova nota" (que não aparece em `rows`) */
  byId: Readonly<Record<string, NoteRow>>
  count: number
  /** já são NOTES_MAX */
  full: boolean
}

export type QuickResult = { ok: true } | { ok: false; reason: NoteFailure | '' }

interface Entry {
  id: string
  text: string
  /** o texto que o host confirmou (null = nunca confirmou) */
  saved: string | null
  created: number
  updated: number
  /** posição na lista: a hora da última ordenação, refeita só ao sair do campo */
  rank: number
  status: NoteStatus
  inflight: { seq: number; text: string } | null
  deleting: { seq: number } | null
  slow: boolean
  retries: number
  tSave?: unknown
  tWait?: unknown
  tSlow?: unknown
  tRetry?: unknown
  tShown?: unknown
}

interface QuickPending {
  id: string
  text: string
  done?: (result: QuickResult) => void
  timer?: unknown
}

export function createNotesStore(deps: NotesDeps) {
  const entries = new Map<string, Entry>()
  const quick = new Map<number, QuickPending>()
  const listeners = new Set<() => void>()
  let loaded = false
  let failed = false
  let seqCounter = 0
  let snapshot: NotesSnapshot | null = null

  const makeId = deps.newId ?? (() => newNoteId())

  const clearTimer = (e: Entry, key: 'tSave' | 'tWait' | 'tSlow' | 'tRetry' | 'tShown') => {
    if (e[key] !== undefined) deps.cancel(e[key])
    e[key] = undefined
  }
  const clearAll = (e: Entry) => {
    for (const key of ['tSave', 'tWait', 'tSlow', 'tRetry', 'tShown'] as const) clearTimer(e, key)
  }

  function emit() {
    snapshot = null
    for (const listener of listeners) listener()
  }

  const baseStatus = (e: Entry): NoteStatus => (e.deleting ? 'deleting' : e.inflight && e.slow ? 'saving' : 'idle')
  /** tem gravação ou repetição à espera */
  const touched = (e: Entry) => e.inflight !== null || e.tSave !== undefined || e.tRetry !== undefined

  function build(): NotesSnapshot {
    const byId: Record<string, NoteRow> = {}
    const rows: NoteRow[] = []
    const all = [...entries.values()].sort((a, b) => b.rank - a.rank || b.created - a.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    for (const e of all) {
      const row: NoteRow = { id: e.id, text: e.text, created: e.created, updated: e.updated, status: e.status, fresh: e.saved === null }
      byId[e.id] = row
      const draft = e.saved === null && isBlank(e.text) && e.inflight === null
      if (!draft) rows.push(row)
    }
    return { loaded, failed, rows, byId, count: rows.length, full: rows.length >= NOTES_MAX }
  }

  // ---------- gravar ----------
  function sendSave(e: Entry) {
    const seq = ++seqCounter
    e.inflight = { seq, text: e.text }
    e.slow = false
    if (e.status !== 'saved') e.status = 'idle'
    deps.send({ type: 'noteSave', id: e.id, text: e.text, seq })
    e.tWait = deps.after(() => onSaveTimeout(e.id, seq), REPLY_WAIT_MS)
    e.tSlow = deps.after(() => {
      e.tSlow = undefined
      if (e.inflight?.seq !== seq) return
      e.slow = true
      if (e.status === 'idle' || e.status === 'saved') e.status = 'saving'
      emit()
    }, SLOW_MS)
  }

  /** Grava já (se há o que gravar): sair do campo, trocar de nota, sair da tela, ocultar */
  function flush(id: string) {
    const e = entries.get(id)
    if (!e || e.deleting) return
    clearTimer(e, 'tSave')
    clearTimer(e, 'tRetry')
    if (isBlank(e.text) || e.text.length > NOTE_TEXT_MAX) return
    if (e.saved !== null && e.text === e.saved) return
    if (e.inflight) return // a resposta confere se o texto mudou e grava de novo
    sendSave(e)
    emit()
  }

  function scheduleRetry(e: Entry) {
    e.retries++
    if (e.retries > RETRIES_MAX) {
      e.status = 'failed'
    } else {
      e.status = 'retrying'
      clearTimer(e, 'tRetry')
      e.tRetry = deps.after(() => {
        e.tRetry = undefined
        flush(e.id)
      }, RETRY_MS)
    }
    emit()
  }

  function endAttempt(e: Entry) {
    clearTimer(e, 'tWait')
    clearTimer(e, 'tSlow')
    e.inflight = null
    e.slow = false
  }

  function onSaveTimeout(id: string, seq: number) {
    const e = entries.get(id)
    if (!e || e.inflight?.seq !== seq) return
    e.tWait = undefined
    endAttempt(e)
    scheduleRetry(e)
  }

  function onSaveResult(e: Entry, message: Extract<HostMessage, { type: 'noteResult' }>) {
    const sent = e.inflight?.text ?? e.text
    endAttempt(e)
    if (message.ok) {
      e.saved = sent
      e.updated = message.updated || e.updated
      e.retries = 0
      e.status = 'saved'
      clearTimer(e, 'tShown')
      e.tShown = deps.after(() => {
        e.tShown = undefined
        if (e.status === 'saved') {
          e.status = baseStatus(e)
          emit()
        }
      }, SAVED_SHOW_MS)
      if (isBlank(e.text)) e.status = 'empty'
      else if (e.text !== sent && e.tSave === undefined && e.text.length <= NOTE_TEXT_MAX) flush(e.id) // digitou enquanto gravava
      emit()
      return
    }
    if (message.reason === 'io') {
      scheduleRetry(e)
      return
    }
    e.status = message.reason === 'full' || message.reason === 'long' ? message.reason : 'failed'
    emit()
  }

  // ---------- apagar ----------
  function sendDelete(e: Entry) {
    const seq = ++seqCounter
    e.deleting = { seq }
    e.status = 'deleting'
    deps.send({ type: 'noteDelete', id: e.id, seq })
    clearTimer(e, 'tWait')
    e.tWait = deps.after(() => onDeleteTimeout(e.id, seq), REPLY_WAIT_MS)
  }

  function deleteFailedAttempt(e: Entry, retry: boolean) {
    e.deleting = null
    e.retries++
    if (!retry || e.retries > RETRIES_MAX) {
      e.status = 'deleteFailed'
    } else {
      e.status = 'deleting'
      e.deleting = { seq: -1 } // à espera da repetição: ainda conta como apagando
      clearTimer(e, 'tRetry')
      e.tRetry = deps.after(() => {
        e.tRetry = undefined
        if (entries.get(e.id) === e) sendDelete(e)
      }, RETRY_MS)
    }
    emit()
  }

  function onDeleteTimeout(id: string, seq: number) {
    const e = entries.get(id)
    if (!e || e.deleting?.seq !== seq) return
    e.tWait = undefined
    deleteFailedAttempt(e, true)
  }

  /** A lixeira: a nota sai da lista só quando o host confirma. Nota que nunca foi enviada sai na hora */
  function remove(id: string) {
    const e = entries.get(id)
    if (!e) return
    if (e.deleting && e.status !== 'deleteFailed') return
    clearTimer(e, 'tSave')
    clearTimer(e, 'tRetry')
    if (e.saved === null && !e.inflight) {
      clearAll(e)
      entries.delete(id)
      emit()
      return
    }
    // um noteSave ainda no ar: a resposta dele deixa de valer, e o noteDelete (que chega depois) leva a nota
    endAttempt(e)
    e.retries = 0
    sendDelete(e)
    emit()
  }

  // ---------- digitar ----------
  /** O texto do campo mudou */
  function setText(id: string, text: string) {
    const e = entries.get(id)
    if (!e || e.deleting) return
    e.text = text
    clearTimer(e, 'tSave')
    clearTimer(e, 'tRetry')
    clearTimer(e, 'tShown')
    e.retries = 0
    if (isBlank(text)) {
      e.status = e.saved === null ? baseStatus(e) : 'empty' // nota que já existe não se apaga esvaziando: a lixeira apaga
    } else if (text.length > NOTE_TEXT_MAX) {
      e.status = 'long'
    } else {
      e.status = baseStatus(e)
      if (e.saved === null || text !== e.saved) {
        e.tSave = deps.after(() => {
          e.tSave = undefined
          flush(id)
        }, SAVE_DELAY_MS)
      }
    }
    emit()
  }

  /** A nota deixou o campo ou a tela: o que ficou em branco volta ao texto salvo (ou some, se nunca foi salvo) e a lista se reordena */
  function leave(id: string) {
    const e = entries.get(id)
    if (!e) return
    flush(id)
    if (isBlank(e.text)) {
      if (e.saved === null && !e.inflight) {
        clearAll(e)
        entries.delete(id)
      } else if (e.saved !== null) {
        e.text = e.saved
        e.status = baseStatus(e)
      }
    }
    settle()
  }

  /** Refaz a ordem (mais recente primeiro): só ao sair do campo, nunca enquanto digita */
  function settle() {
    for (const e of entries.values()) e.rank = e.updated
    emit()
  }

  /** "Nova nota": abre um rascunho em branco (a nota nasce no primeiro caractere). null = lista cheia */
  function newNote(): string | null {
    for (const e of entries.values()) if (e.saved === null && isBlank(e.text) && e.inflight === null) return e.id
    if (build().full) return null
    const id = makeId()
    const now = deps.now()
    entries.set(id, { id, text: '', saved: null, created: now, updated: now, rank: now, status: 'idle', inflight: null, deleting: null, slow: false, retries: 0 })
    emit()
    return id
  }

  /** Grava o que estiver à espera (ocultar a janela, fechar o painel) */
  function flushAll() {
    for (const e of [...entries.values()]) if (e.tSave !== undefined || e.tRetry !== undefined) flush(e.id)
  }

  // ---------- anotar pela busca ----------
  /** "> nota texto" + Enter: grava uma nota nova (ou repete a mesma, com o mesmo id) e avisa o resultado; sem resposta em 2 s, avisa falha (e uma resposta tardia ainda entra na lista) */
  function quickSave(id: string, text: string, done: (result: QuickResult) => void): () => void {
    if (isBlank(text) || text.length > NOTE_TEXT_MAX) {
      done({ ok: false, reason: isBlank(text) ? 'empty' : 'long' })
      return () => {}
    }
    const seq = ++seqCounter
    const pending: QuickPending = { id, text, done }
    quick.set(seq, pending)
    deps.send({ type: 'noteSave', id, text, seq })
    pending.timer = deps.after(() => {
      pending.timer = undefined
      const fn = pending.done
      pending.done = undefined
      fn?.({ ok: false, reason: 'io' })
    }, REPLY_WAIT_MS)
    return () => {
      pending.done = undefined // quem pediu saiu de cena: a resposta ainda põe a nota na lista, sem avisar ninguém
    }
  }

  function onQuickResult(seq: number, pending: QuickPending, message: Extract<HostMessage, { type: 'noteResult' }>) {
    quick.delete(seq)
    if (pending.timer !== undefined) deps.cancel(pending.timer)
    if (message.ok) {
      const now = message.updated || deps.now()
      const e = entries.get(pending.id)
      if (e) {
        e.saved = pending.text
        if (!touched(e)) e.text = pending.text
        e.updated = now
      } else {
        entries.set(pending.id, { id: pending.id, text: pending.text, saved: pending.text, created: now, updated: now, rank: now, status: 'idle', inflight: null, deleting: null, slow: false, retries: 0 })
      }
      settle()
    }
    pending.done?.(message.ok ? { ok: true } : { ok: false, reason: message.reason })
  }

  // ---------- do host ----------
  function onNotes(message: Extract<HostMessage, { type: 'notes' }>) {
    loaded = true
    if (!message.ok) {
      failed = true
      emit()
      return
    }
    failed = false
    const items = parseNotes(message.items)
    const ids = new Set(items.map((item) => item.id))
    for (const item of items) {
      const e = entries.get(item.id)
      if (!e) {
        entries.set(item.id, { id: item.id, text: item.text, saved: item.text, created: item.created, updated: item.updated, rank: item.updated, status: 'idle', inflight: null, deleting: null, slow: false, retries: 0 })
        continue
      }
      // texto digitado e ainda não gravado: o do campo vale; o resto segue o host
      const mine = e.saved !== null && e.text !== e.saved
      e.saved = item.text
      e.created = item.created
      e.updated = item.updated
      if (!mine && !touched(e)) e.text = item.text
    }
    for (const e of [...entries.values()]) {
      if (ids.has(e.id)) continue
      // a nota não está mais no host: sai, a não ser que haja texto que ainda não chegou lá
      if (e.deleting || (e.saved !== null && !touched(e) && e.text === e.saved)) {
        clearAll(e)
        entries.delete(e.id)
      }
    }
    settle()
  }

  function onResult(message: Extract<HostMessage, { type: 'noteResult' }>) {
    const pending = quick.get(message.seq)
    if (pending && pending.id === message.id) return onQuickResult(message.seq, pending, message)
    const e = entries.get(message.id)
    if (!e) return
    if (e.deleting && e.deleting.seq === message.seq) {
      clearTimer(e, 'tWait')
      if (message.ok) {
        clearAll(e)
        entries.delete(e.id)
        emit()
      } else {
        deleteFailedAttempt(e, message.reason === 'io')
      }
      return
    }
    if (e.inflight && e.inflight.seq === message.seq) onSaveResult(e, message)
    // outro seq: resposta antiga, ignorada
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    getSnapshot(): NotesSnapshot {
      if (!snapshot) snapshot = build()
      return snapshot
    },
    onHostMessage(message: HostMessage) {
      if (message.type === 'notes') onNotes(message)
      else if (message.type === 'noteResult') onResult(message)
    },
    /** Pede a lista ao host (de novo, no "Tentar de novo") */
    load() {
      deps.send({ type: 'notes' })
    },
    setText,
    flush,
    flushAll,
    leave,
    settle,
    newNote,
    remove,
    quickSave,
  }
}

export type NotesStore = ReturnType<typeof createNotesStore>
