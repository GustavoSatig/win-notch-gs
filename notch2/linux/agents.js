// @ts-check
'use strict'
// Subagentes do Claude Code por sessão (mesmo contrato do host do Windows, agents.ps1). O hook grava em <dados>/agentes/<sessao>/:
//   <agentId>.json  um por subagente;  sessao.json  modelo/esforço/contexto da sessão (status line)
//   lancar-*.pend/.usado, *.tmp e *.lock  internos do hook (ignorados; os velhos são apagados)
// O host só avisa a interface quando algo muda (fs.watch recursivo + espera de 400 ms). Parado não gasta nada.
// Mensagem: { type: 'agents', sessions: [{ id, info, agents }] }, até 12 sessões (as mais recentes) e 40 agentes por sessão.

const fs = require('node:fs')
const path = require('node:path')

const DEBOUNCE_MS = 400
const MAX_AGE_MS = 6 * 3600 * 1000
const TEMP_AGE_MS = 3600 * 1000
const CLEAN_EVERY_MS = 60 * 1000
const MAX_BYTES = 65536
const MAX_PER_SESSION = 40
const MAX_SESSIONS = 12
const SESSION_ID = /^[\w-]+$/

/** Apaga o que ficou velho: agentes e lançamentos soltos, travas esquecidas e pastas de sessão paradas @param {string} dir @param {number} now */
function cleanFolder(dir, now) {
  let sessions = []
  try { sessions = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()) } catch { return }
  for (const s of sessions) {
    const sdir = path.join(dir, s.name)
    try {
      let newest = 0
      for (const e of fs.readdirSync(sdir, { withFileTypes: true })) {
        const p = path.join(sdir, e.name)
        let st
        try { st = fs.statSync(p) } catch { continue }
        const age = now - st.mtimeMs
        if (e.isDirectory()) {
          if (e.name.endsWith('.lock') && age > TEMP_AGE_MS) { try { fs.rmSync(p, { recursive: true, force: true }) } catch {} }
          continue
        }
        const ext = path.extname(e.name)
        const isTemp = ext === '.pend' || ext === '.usado' || ext === '.tmp'
        const isOldAgent = ext === '.json' && e.name !== 'sessao.json' && age > MAX_AGE_MS
        if ((isTemp && age > TEMP_AGE_MS) || isOldAgent) { try { fs.rmSync(p, { force: true }) } catch {}; continue }
        newest = Math.max(newest, st.mtimeMs)
      }
      if (!newest) { try { newest = fs.statSync(sdir).mtimeMs } catch {} }
      if (now - newest > MAX_AGE_MS) { try { fs.rmSync(sdir, { recursive: true, force: true }) } catch {} }
    } catch {}
  }
}

/**
 * Lê as pastas das sessões. Devolve a assinatura (nome + data + tamanho) e os grupos já ordenados.
 * @param {string} dir
 * @param {Map<string, { stamp: string, data: any }>} cache caminho -> último JSON lido (só relê o que mudou)
 */
function readAgents(dir, cache) {
  const sig = []
  const groups = []
  const seen = new Set()
  let sessions = []
  try { sessions = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && SESSION_ID.test(d.name)) } catch { return { signature: '', sessions: [] } }
  for (const s of sessions) {
    const sdir = path.join(dir, s.name)
    /** @type {{ file: string, mtime: number, size: number, name: string }[]} */
    let files = []
    try {
      files = fs.readdirSync(sdir).filter((n) => n.endsWith('.json')).map((n) => {
        const file = path.join(sdir, n)
        const st = fs.statSync(file)
        return { file, mtime: st.mtimeMs, size: st.size, name: n }
      })
    } catch { continue }
    if (!files.length) continue
    for (const f of files) sig.push(`${f.file}|${f.mtime}|${f.size}`)
    const read = (/** @type {{ file: string, mtime: number, size: number }} */ f) => {
      seen.add(f.file)
      const stamp = `${f.mtime}|${f.size}`
      const hit = cache.get(f.file)
      if (hit && hit.stamp === stamp) return hit.data
      let data = null
      if (f.size > 0 && f.size <= MAX_BYTES) { try { data = JSON.parse(fs.readFileSync(f.file, 'utf8')) } catch {} }
      cache.set(f.file, { stamp, data })
      return data
    }
    const infoFile = files.find((f) => f.name === 'sessao.json')
    const info = infoFile ? read(infoFile) : null
    const agentFiles = files.filter((f) => f.name !== 'sessao.json').sort((a, b) => b.mtime - a.mtime).slice(0, MAX_PER_SESSION)
    const agents = []
    let newest = 0
    for (const f of agentFiles) {
      const data = read(f)
      if (data && typeof data === 'object') { agents.push(data); newest = Math.max(newest, f.mtime) }
    }
    if (!agents.length) continue
    groups.push({ newest, group: { id: s.name, info: info && typeof info === 'object' ? info : null, agents } })
  }
  for (const key of [...cache.keys()]) if (!seen.has(key)) cache.delete(key)
  groups.sort((a, b) => b.newest - a.newest)
  return { signature: sig.sort().join(';'), sessions: groups.slice(0, MAX_SESSIONS).map((g) => g.group) }
}

/**
 * @param {{ paths: ReturnType<typeof import('./paths').notchPaths>, send: (m: object) => void, log: (m: string) => void, now?: () => number }} deps
 */
function createAgents({ paths, send, log, now = Date.now }) {
  const dir = path.join(paths.data, 'agentes')
  /** @type {Map<string, { stamp: string, data: any }>} */
  const cache = new Map()
  /** @type {fs.FSWatcher | null} */
  let watcher = null
  /** @type {NodeJS.Timeout | null} */
  let pending = null
  /** @type {string | null} */
  let signatureSent = null
  let cleanedAt = 0

  /** @param {boolean} [force] */
  function update(force = false) {
    try {
      if (!fs.existsSync(dir)) {
        if (force || signatureSent) { signatureSent = ''; send({ type: 'agents', sessions: [] }) }
        return
      }
      if (now() - cleanedAt >= CLEAN_EVERY_MS) { cleanedAt = now(); cleanFolder(dir, now()) }
      const r = readAgents(dir, cache)
      if (!force && r.signature === signatureSent) return
      signatureSent = r.signature
      send({ type: 'agents', sessions: r.sessions })
    } catch (e) { log(`Agentes: ${e}`) }
  }

  function schedule() {
    if (pending) return
    pending = setTimeout(() => { pending = null; update() }, DEBOUNCE_MS)
  }

  function start() {
    if (watcher) return
    try {
      fs.mkdirSync(dir, { recursive: true })
      watcher = fs.watch(dir, { recursive: true }, (_e, name) => { if (!name || String(name).endsWith('.json') || !String(name).includes('.')) schedule() })
    } catch (e) { log(`Agentes (vigia): ${e}`) }
    cleanedAt = 0
    update(true)
  }

  function stop() {
    if (watcher) { watcher.close(); watcher = null }
    if (pending) { clearTimeout(pending); pending = null }
    cache.clear()
    signatureSent = null
  }

  return { start, stop, update, get running() { return Boolean(watcher) } }
}

module.exports = { createAgents, readAgents, cleanFolder }
