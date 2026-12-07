// @ts-check
'use strict'
// Fila de prompts: anotados no notch, usados quando o Claude termina. Mesmo arquivo e mesmo despacho do host do Windows
// (notch2/host/queue.ps1 e queue-dispatch.ps1):
//   <dados>/fila.json                  [{ id, texto, criado, sessao }] (sessao vazia = qualquer sessão); 50 itens, 8000 caracteres cada
//   <dados>/claude/<sessao>.proximo    o host grava o próximo item de cada sessão ({ id, texto, sessao }, tmp + rename)
//   .perguntando / .enviado            o hook.js renomeia no Stop: pergunta no notch; Sim -> .enviado (o host tira o item da fila)
// Itens de "qualquer sessão" só valem quando há uma sessão aberta só. Ajuste "autoQueue" desligado: nenhum .proximo.
// Eventos: fs.watch na pasta claude/ (sessões e .enviado), juntando avisos em 150 ms.

const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const QUEUE_MAX = 50
const QUEUE_TEXT_MAX = 8000
const NEXT_EXT = '.proximo'
const ASK_EXT = '.perguntando'
const SENT_EXT = '.enviado'
const ASK_STALE_MS = 150 * 1000 // .perguntando mais velho que isso = o hook morreu no meio da pergunta
const DEBOUNCE_MS = 150
const SESSION_ID = /^[\w-]+$/

/** @typedef {{ id: string, texto: string, criado: string, sessao: string }} QueueEntry */

/** @param {string} file @returns {QueueEntry[]} */
function readQueue(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    const list = Array.isArray(data) ? data : data && typeof data === 'object' ? [data] : []
    return list
      .filter((e) => e && typeof e.id === 'string' && e.id && typeof e.texto === 'string' && e.texto)
      .map((e) => ({ id: e.id, texto: e.texto, criado: String(e.criado || ''), sessao: typeof e.sessao === 'string' ? e.sessao : '' }))
  } catch { return [] }
}

/** Grava atômico @param {string} file @param {QueueEntry[]} entries */
function writeQueue(file, entries) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(entries.map((e) => ({ id: e.id, texto: e.texto, criado: e.criado, sessao: e.sessao })), null, 2))
  fs.renameSync(tmp, file)
}

/** Item novo (texto aparado e cortado; sessão inválida vira "qualquer") @param {QueueEntry[]} entries @param {unknown} text @param {unknown} session @param {Date} [now] */
function addEntry(entries, text, session, now = new Date()) {
  let t = String(text ?? '').trim()
  if (!t) return entries
  if (t.length > QUEUE_TEXT_MAX) t = t.slice(0, QUEUE_TEXT_MAX)
  const s = typeof session === 'string' && SESSION_ID.test(session) ? session : ''
  const entry = { id: crypto.randomBytes(6).toString('hex'), texto: t, criado: now.toISOString().slice(0, 19), sessao: s }
  return [...entries, entry].slice(-QUEUE_MAX)
}

/** Sobe um item uma posição dentro da seção dele (troca com o anterior de mesmo destino) @param {QueueEntry[]} entries @param {string} id */
function moveUp(entries, id) {
  const list = [...entries]
  const i = list.findIndex((e) => e.id === id)
  if (i <= 0) return list
  for (let j = i - 1; j >= 0; j--) {
    if (list[j].sessao === list[i].sessao) { [list[j], list[i]] = [list[i], list[j]]; break }
  }
  return list
}

/**
 * Próximo item de cada sessão: o primeiro dela na ordem da fila; com uma sessão aberta só, "qualquer" conta como dela.
 * @param {QueueEntry[]} entries @param {string[]} sessionIds
 * @returns {Map<string, QueueEntry>}
 */
function wantedNext(entries, sessionIds) {
  /** @type {Map<string, QueueEntry>} */
  const wanted = new Map()
  const only = sessionIds.length === 1 ? sessionIds[0] : null
  for (const e of entries) {
    const dest = e.sessao || only
    if (dest && !wanted.has(dest)) wanted.set(dest, e)
  }
  return wanted
}

/** Lista para a interface @param {QueueEntry[]} entries */
function queueMessage(entries) {
  return { type: 'queue', items: entries.map((e) => ({ id: e.id, text: e.texto, session: e.sessao })) }
}

/**
 * @param {{ paths: ReturnType<typeof import('./paths').notchPaths>, send: (m: object) => void, log: (m: string) => void,
 *           enabled: () => boolean, autoSend: () => boolean,
 *           clipboard: { readText: () => string | Promise<string>, writeText: (t: string) => void | Promise<void> },
 *           focus: (project: string, origin?: string) => Promise<boolean>, keyboardOff: () => Promise<void> | void, now?: () => number }} deps
 */
function createQueue({ paths, send, log, enabled, autoSend, clipboard, focus, keyboardOff, now = Date.now }) {
  const file = path.join(paths.data, 'fila.json')
  const dir = paths.claude
  let sessionsKey = ''
  /** @type {fs.FSWatcher | null} */
  let watcher = null
  /** @type {NodeJS.Timeout | null} */
  let pending = null

  const load = () => readQueue(file)
  const sendQueue = () => send(queueMessage(load()))

  /** @param {string} ext */
  function listExt(ext) {
    try { return fs.readdirSync(dir).filter((n) => n.endsWith(ext)).map((n) => path.join(dir, n)) } catch { return [] }
  }

  function sessionIds() {
    try { return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)).sort() } catch { return [] }
  }

  /** Tira o .proximo/.perguntando (rename: se o hook já levou, falha e tudo bem) @param {string} p */
  function retire(p) {
    const gone = `${p}.${process.pid}.retirado`
    try { fs.renameSync(p, gone); fs.rmSync(gone, { force: true }) } catch {}
  }

  /** Grava o .proximo (tmp + link: nunca sobrescreve um que já exista) @param {string} p @param {QueueEntry} entry @param {string} session */
  function writeNext(p, entry, session) {
    const tmp = `${p}.${process.pid}.tmp`
    try {
      fs.writeFileSync(tmp, JSON.stringify({ id: entry.id, texto: entry.texto, sessao: session }))
      fs.linkSync(tmp, p) // falha se já existir (como o File.Move do Windows)
    } catch {} finally { try { fs.rmSync(tmp, { force: true }) } catch {} }
  }

  /**
   * Acerta tudo: consome os enviados, solta destinos de sessões que sumiram e deixa um .proximo por sessão com item.
   * @param {boolean} [ifSessionsChanged] só faz algo se a lista de sessões mudou ou se há .enviado
   */
  function dispatch(ifSessionsChanged = false) {
    if (!enabled()) return
    try {
      const ids = sessionIds()
      const key = ids.join(',')
      const sentFiles = listExt(SENT_EXT)
      if (ifSessionsChanged && key === sessionsKey && !sentFiles.length) return
      sessionsKey = key
      let entries = load()
      let changed = false

      // 1. Enviados pelo hook (Sim no notch): saem da fila e a interface avisa
      for (const f of sentFiles) {
        const session = path.basename(f, SENT_EXT)
        let sent = null
        try { sent = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
        try { fs.rmSync(f, { force: true }) } catch {}
        if (!sent || typeof sent.id !== 'string') continue
        const before = entries.length
        entries = entries.filter((e) => e.id !== sent.id)
        if (entries.length !== before) changed = true
        send({ type: 'queueSent', id: sent.id, session, text: typeof sent.texto === 'string' ? sent.texto : '' })
        log(`Fila: enviado ${sent.id} para ${session}`)
      }

      // 2. Sessão de destino fechada: o item volta para "qualquer sessão"
      for (const e of entries) if (e.sessao && !ids.includes(e.sessao)) { e.sessao = ''; changed = true }
      if (changed) writeQueue(file, entries)

      // 3. Próximo de cada sessão (ajuste desligado = nenhum)
      const wanted = autoSend() ? wantedNext(entries, ids) : new Map()

      // 4. .proximo/.perguntando que não serve mais: retira; .perguntando abandonado: apaga
      const t = now()
      for (const f of [...listExt(NEXT_EXT), ...listExt(ASK_EXT)]) {
        const ask = f.endsWith(ASK_EXT)
        const session = path.basename(f, ask ? ASK_EXT : NEXT_EXT)
        if (ask) {
          try { if (t - fs.statSync(f).mtimeMs > ASK_STALE_MS) { fs.rmSync(f, { force: true }); continue } } catch { continue }
        }
        let current = null
        try { current = JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
        const want = wanted.get(session)
        if (want && current && current.id === want.id && current.texto === want.texto) continue
        retire(f)
      }

      // 5. Grava o que falta (na ordem em que o hook renomeia: .proximo, .perguntando, .enviado)
      for (const [session, entry] of wanted) {
        const next = path.join(dir, session + NEXT_EXT)
        if (fs.existsSync(next) || fs.existsSync(path.join(dir, session + ASK_EXT)) || fs.existsSync(path.join(dir, session + SENT_EXT))) continue
        writeNext(next, entry, session)
      }

      // Marcador de cadeia do hook de sessões que não existem mais
      for (const f of listExt('.cadeia')) if (!ids.includes(path.basename(f, '.cadeia'))) { try { fs.rmSync(f, { force: true }) } catch {} }

      if (changed) sendQueue()
    } catch (e) { log(`Fila (envio): ${e}`) }
  }

  function schedule() {
    if (pending) return
    pending = setTimeout(() => { pending = null; dispatch(true) }, DEBOUNCE_MS)
  }

  function start() {
    if (watcher) return
    try {
      fs.mkdirSync(dir, { recursive: true })
      watcher = fs.watch(dir, (_event, name) => { if (!name || name.endsWith('.json') || name.endsWith(SENT_EXT)) schedule() })
    } catch (e) { log(`Fila (vigia): ${e}`) }
    dispatch()
  }

  /** Notch fechando ou fila desligada: tira os .proximo e cancela as perguntas abertas */
  function stop() {
    if (watcher) { watcher.close(); watcher = null }
    if (pending) { clearTimeout(pending); pending = null }
    for (const f of [...listExt(NEXT_EXT), ...listExt(ASK_EXT)]) retire(f)
    sessionsKey = ''
  }

  /** Mensagens queue* da interface @param {any} msg */
  async function handle(msg) {
    try {
      switch (msg.type) {
        case 'queue': break
        case 'queueAdd': writeQueue(file, addEntry(load(), msg.text, msg.session)); break
        case 'queuePaste': writeQueue(file, addEntry(load(), await clipboard.readText(), msg.session)); break
        case 'queueTarget': {
          const s = typeof msg.session === 'string' ? msg.session : ''
          if (s && !SESSION_ID.test(s)) return
          writeQueue(file, load().map((e) => (e.id === msg.id ? { ...e, sessao: s } : e)))
          break
        }
        case 'queueRemove': writeQueue(file, load().filter((e) => e.id !== msg.id)); break
        case 'queueUp': writeQueue(file, moveUp(load(), String(msg.id))); break
        case 'queueUse': {
          // Usar: copia o prompt, tira da fila e traz o VS Code do projeto
          const entry = load().find((e) => e.id === msg.id)
          if (!entry) break
          await clipboard.writeText(entry.texto)
          writeQueue(file, load().filter((e) => e.id !== msg.id))
          await keyboardOff()
          await focus(typeof msg.project === 'string' ? msg.project : '', typeof msg.origin === 'string' ? msg.origin : undefined)
          break
        }
        default: return
      }
    } catch (e) { log(`Fila (${msg.type}): ${e}`) }
    sendQueue()
    if (msg.type !== 'queue') dispatch()
  }

  return { start, stop, handle, dispatch, sendQueue, file }
}

module.exports = { createQueue, readQueue, writeQueue, addEntry, moveUp, wantedNext, queueMessage, QUEUE_MAX, QUEUE_TEXT_MAX }
