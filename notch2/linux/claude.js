// @ts-check
'use strict'
// Claude Code: lê o que o hook (notch/claude/hook.js) grava na pasta de dados e manda para a interface; grava a resposta do clique.
//   claude/<sessao>.json            sessões (esquecidas depois de 6 h sem atualizar: apaga)
//   claude/pedidos/<id>.json        pedidos de permissão e perguntas (órfãos depois de 15 min: apaga)
//   claude/respostas/<id>.json      resposta do clique (grava atômica; o hook lê e apaga)
//   claude-limite.json              aviso de limite de uso atingido
//   notch2.vivo                     batimento a cada 5 s: o hook só espera clique se ele estiver com menos de 15 s
// Formatos: ui/src/contracts/files.ts. Eventos por fs.watch (junta avisos em 100 ms) + releitura a cada 15 s.

const fs = require('node:fs')
const path = require('node:path')

const SESSION_MAX_AGE_MS = 6 * 3600 * 1000
const REQUEST_MAX_AGE_MS = 15 * 60 * 1000
const REREAD_MS = 15000
const HEARTBEAT_MS = 5000
const DEBOUNCE_MS = 100
const DECISIONS = ['permitir', 'negar', 'terminal', 'responder']
const TEXT_MAX = 2000 // motivo ao negar e resposta de texto livre

/** Texto de 1 a TEXT_MAX caracteres (não só espaços) @param {unknown} v @returns {v is string} */
function validText(v) {
  return typeof v === 'string' && v.trim().length > 0 && v.length <= TEXT_MAX
}

/** @param {unknown} v @returns {v is Record<string, any>} */
function isObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * Lê os .json de uma pasta (ordem de nome): descarta JSON inválido e o que não tem `id` de texto; apaga os velhos demais.
 * @param {string} folder
 * @param {number} maxAgeMs
 * @param {number} now
 * @returns {Record<string, any>[]}
 */
function readJsonFolder(folder, maxAgeMs, now) {
  let names
  try { names = fs.readdirSync(folder).filter((n) => n.endsWith('.json')).sort() } catch { return [] }
  const out = []
  for (const name of names) {
    const file = path.join(folder, name)
    try {
      if (now - fs.statSync(file).mtimeMs > maxAgeMs) { fs.rmSync(file, { force: true }); continue }
      const data = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (isObject(data) && typeof data.id === 'string') out.push(data)
    } catch { /* arquivo incompleto ou inválido: o hook grava de novo */ }
  }
  return out
}

/** Nome + horário de gravação de cada arquivo: só relê quando isto muda @param {string[]} folders @param {string} limitFile */
function signature(folders, limitFile) {
  const parts = []
  for (const folder of folders) {
    let names = []
    try { names = fs.readdirSync(folder).filter((n) => n.endsWith('.json')).sort() } catch {}
    for (const n of names) {
      try { parts.push(`${path.join(folder, n)}|${fs.statSync(path.join(folder, n)).mtimeMs}`) } catch {}
    }
  }
  try { parts.push(`${limitFile}|${fs.statSync(limitFile).mtimeMs}`) } catch {}
  return parts.join(';')
}

/** @param {string} file */
function readLimit(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    return isObject(data) ? data : null
  } catch { return null }
}

/**
 * @param {{ paths: ReturnType<typeof import('./paths').notchPaths>, send: (message: object) => void, log: (m: string) => void, now?: () => number }} deps
 */
function createClaude({ paths, send, log, now = Date.now }) {
  let signatureNow = ''
  let enabled = true
  /** @type {fs.FSWatcher[]} */
  let watchers = []
  /** @type {NodeJS.Timeout[]} */
  let timers = []
  /** @type {NodeJS.Timeout | null} */
  let pending = null

  /** Lê tudo e manda `claude` se algo mudou (ou sempre, com force) @param {boolean} [force] */
  function refresh(force = false) {
    try {
      const sig = signature([paths.claude, paths.requests], paths.limit)
      if (!force && sig === signatureNow) return
      signatureNow = sig
      const t = now()
      send({
        type: 'claude',
        sessions: readJsonFolder(paths.claude, SESSION_MAX_AGE_MS, t),
        requests: readJsonFolder(paths.requests, REQUEST_MAX_AGE_MS, t),
        limit: readLimit(paths.limit),
      })
    } catch (e) { log(`claude: ${e}`) }
  }

  function scheduleRefresh() {
    if (pending) return
    pending = setTimeout(() => { pending = null; refresh() }, DEBOUNCE_MS)
  }

  function beat() {
    if (!enabled) return
    try {
      const tmp = `${paths.heartbeat}.${process.pid}.tmp`
      fs.writeFileSync(tmp, new Date(now()).toISOString())
      fs.renameSync(tmp, paths.heartbeat)
    } catch (e) { log(`batimento: ${e}`) }
  }

  function removeHeartbeat() {
    try { fs.rmSync(paths.heartbeat, { force: true }) } catch {}
  }

  /** Liga ou desliga o módulo Claude: desligado, não há batimento e o hook volta a perguntar no terminal @param {boolean} on */
  function setEnabled(on) {
    enabled = on
    if (on) beat(); else removeHeartbeat()
  }

  function start() {
    fs.mkdirSync(paths.requests, { recursive: true })
    fs.mkdirSync(paths.answers, { recursive: true })
    for (const folder of [paths.claude, paths.requests, paths.data]) {
      try { watchers.push(fs.watch(folder, scheduleRefresh)) } catch (e) { log(`watch ${folder}: ${e}`) }
    }
    timers.push(setInterval(() => refresh(), REREAD_MS), setInterval(beat, HEARTBEAT_MS))
    beat()
  }

  function stop() {
    for (const w of watchers) w.close()
    for (const t of timers) clearInterval(t)
    if (pending) clearTimeout(pending)
    watchers = []; timers = []; pending = null
    removeHeartbeat()
  }

  /**
   * Resposta do clique (permissão ou pergunta). Recusa id fora de ^[\w-]+$, decisão desconhecida, `responder` sem escolhas, motivo fora de `negar`,
   * texto livre fora de `responder`, texto vazio ou com mais de 2000 caracteres e `always` que não seja `true` ou venha fora de `permitir`.
   * O texto nunca vai para o log. `always` ("Sempre") só liga `sempre: true` na resposta: a regra fica na memória do hook.
   * @param {unknown} id @param {unknown} decision @param {unknown} [choices] pergunta -> rótulo (ou texto, nas `free`)
   * @param {unknown} [message] motivo ao negar (em plano, o que mudar) @param {unknown} [free] perguntas de `choices` cuja resposta é texto livre
   * @param {unknown} [always] "Sempre": só `true` literal e só com `permitir`
   * @returns {boolean} gravou?
   */
  function answer(id, decision, choices, message, free, always) {
    if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || typeof decision !== 'string' || !DECISIONS.includes(decision)) return false
    /** @type {{ decisao: string, respostas?: Record<string, string>, livres?: string[], mensagem?: string, sempre?: true }} */
    const reply = { decisao: decision }
    if (always !== undefined && always !== null) {
      if (always !== true || decision !== 'permitir') { log('resposta de permissão recusada: sempre inválido'); return false }
      reply.sempre = true
    }
    if (message !== undefined && message !== null) {
      if (decision !== 'negar' || !validText(message)) { log('resposta de permissão recusada: motivo inválido'); return false }
      reply.mensagem = message
    }
    if (decision === 'responder') {
      if (!isObject(choices)) return false
      /** @type {Record<string, string>} */
      const map = {}
      for (const [k, v] of Object.entries(choices)) if (typeof v === 'string') map[k] = v
      if (!Object.keys(map).length) return false
      reply.respostas = map
      if (free !== undefined && free !== null) {
        if (!Array.isArray(free) || free.length > 4 || new Set(free).size !== free.length || !free.every((q) => typeof q === 'string' && Object.prototype.hasOwnProperty.call(map, q) && validText(map[q]))) {
          log('resposta de permissão recusada: texto livre inválido')
          return false
        }
        if (free.length) reply.livres = free
      }
    } else if (free !== undefined && free !== null) { log('resposta de permissão recusada: texto livre sem pergunta'); return false }
    try {
      fs.mkdirSync(paths.answers, { recursive: true })
      const file = path.join(paths.answers, `${id}.json`)
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(reply))
      fs.renameSync(tmp, file)
      return true
    } catch (e) { log(`resposta de permissão: ${e}`); return false }
  }

  return { start, stop, refresh, answer, setEnabled, beat }
}

module.exports = { createClaude, readJsonFolder, SESSION_MAX_AGE_MS, REQUEST_MAX_AGE_MS }
