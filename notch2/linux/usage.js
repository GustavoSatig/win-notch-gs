// @ts-check
'use strict'
// Uso do limite da IA (chip "uso" e aba Agora) e status line do Claude Code. Mesmo contrato do host do Windows (usage.ps1):
//   <dados>/uso/<fonte>.json   cada fonte grava o seu (a do Claude: notch/claude/statusline.js); versao 1, fonte = nome do arquivo
//   ~/.claude.json             o Claude Code guarda ali o último uso (cachedUsageUtilization). SÓ LEITURA, sem token, sem conta:
//                              o arquivo é varrido como texto e só os objetos cachedUsageUtilization e oauthAccount são lidos
// Para o Claude vale o mais novo entre a status line e o cache ("via":"cache"). O histórico do Claude Desktop não existe no Linux.
// Contas: cada conta do Claude é uma fonte própria, `claude-<chave>` (chave = 12 primeiros hex do SHA-256 do organizationUuid em minúsculas, a mesma da
// status line e do host do Windows). Só o hash sai daqui: UUID, e-mail e nome da conta nunca vão para arquivo, log ou mensagem.
// Eventos: fs.watch na pasta uso/ e na pasta do ~/.claude.json (só o nome do arquivo), juntando avisos em 1 s.
// Testes: NOTCH_CLAUDE_JSON troca o ~/.claude.json e NOTCH_CLAUDE_SETTINGS o ~/.claude/settings.json.

const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const MAX_FILES = 8 // outras fontes (que não são o Claude) lidas por vez
const MAX_CLAUDE = 4 // contas do Claude mostradas por vez (as de leitura mais nova)
const MAX_BYTES = 32 * 1024
const CLAUDE_JSON_MAX = 32 * 1024 * 1024
const DEBOUNCE_MS = 1000
const SOURCE_ID = /^[a-z0-9-]{1,32}$/
const CLAUDE_FILE_ID = /^claude(-[0-9a-f]{12})?$/
const ACCOUNT_KEY = /^[0-9a-f]{12}$/

/** Fim da string que abre em `start` (índice da aspa que fecha) ou -1 @param {string} t @param {number} start */
function skipString(t, start) {
  for (let i = start + 1; i < t.length; i++) {
    const c = t.charCodeAt(i)
    if (c === 92) { i++; continue } // barra invertida
    if (c === 34) return i
  }
  return -1
}

/** Fim do objeto que abre em `start` ou -1 @param {string} t @param {number} start */
function skipObject(t, start) {
  let depth = 0
  for (let i = start; i < t.length; i++) {
    const c = t[i]
    if (c === '"') { const e = skipString(t, i); if (e < 0) return -1; i = e; continue }
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return i }
  }
  return -1
}

/**
 * Varre o texto do ~/.claude.json uma vez e devolve o texto dos objetos cachedUsageUtilization e oauthAccount (os de menor profundidade).
 * Não usa JSON.parse no arquivo todo: ele é grande e tem chaves que só diferem na caixa. complete = false se o texto estiver cortado.
 * @param {string} t
 */
function scanClaudeJson(t) {
  /** @type {{ cache: string | null, account: string | null, complete: boolean }} */
  const out = { cache: null, account: null, complete: false }
  let cacheDepth = Infinity
  let accountDepth = Infinity
  let depth = 0
  let sawObject = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (c === '{' || c === '[') { depth++; if (c === '{') sawObject = true; continue }
    if (c === '}' || c === ']') { depth--; continue }
    if (c !== '"') continue
    const end = skipString(t, i)
    if (end < 0) return out
    let j = end + 1
    while (j < t.length && /\s/.test(t[j])) j++
    if (t[j] === ':') {
      const key = t.slice(i + 1, end)
      const isCache = key === 'cachedUsageUtilization' && depth < cacheDepth
      const isAccount = key === 'oauthAccount' && depth < accountDepth
      if (isCache || isAccount) {
        let k = j + 1
        while (k < t.length && /\s/.test(t[k])) k++
        if (t[k] === '{') {
          const close = skipObject(t, k)
          if (close < 0) return out
          const body = t.slice(k, close + 1)
          if (isCache) { out.cache = body; cacheDepth = depth } else { out.account = body; accountDepth = depth }
          i = close
          continue
        }
      }
    }
    i = end
  }
  out.complete = sawObject && depth === 0
  return out
}

/** resets_at em ISO (aceita texto ISO ou número em s/ms) @param {unknown} v */
function resetIso(v) {
  if (v === null || v === undefined || typeof v === 'boolean') return null
  if (typeof v === 'string') { const d = Date.parse(v); return Number.isFinite(d) ? new Date(d).toISOString() : null }
  const n = Number(v)
  if (!Number.isFinite(n) || n <= 0) return null
  return new Date(n < 1e11 ? n * 1000 : n).toISOString()
}

/** @param {unknown} v */
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** @param {string} id @param {string} label @param {number} value @param {unknown} resetsAt */
function windowOf(id, label, value, resetsAt) {
  return { id, rotulo: label, uso: Math.round(value * 10) / 10, volta: resetIso(resetsAt) }
}

/** Chave da conta: 12 primeiros hex do SHA-256 do organizationUuid em minúsculas; null se não parecer um UUID @param {unknown} organizationUuid */
function accountKey(organizationUuid) {
  const org = typeof organizationUuid === 'string' ? organizationUuid.trim().toLowerCase() : ''
  if (!/^[0-9a-f-]{16,64}$/.test(org)) return null
  return crypto.createHash('sha256').update(org).digest('hex').slice(0, 12)
}

/** Nome do plano como rótulo curto (1 a 24 caracteres: letras, números, espaço, ponto, + e -); null se for outra coisa (e-mail e afins nunca passam) @param {unknown} v */
function planName(v) {
  const name = typeof v === 'string' ? v.trim() : ''
  return /^[\p{L}\p{N}][\p{L}\p{N} .+-]{0,23}$/u.test(name) ? name : null
}

/**
 * Conta logada a partir do texto do oauthAccount: { key, plan } (key null = sem conta legível). Só organizationUuid e planDisplayName são lidos. Nunca lança
 * @param {string | null} accountText
 * @returns {{ key: string | null, plan: string | null }}
 */
function parseAccount(accountText) {
  try {
    const account = accountText ? JSON.parse(accountText) : null
    const key = account && typeof account === 'object' ? accountKey(account.organizationUuid) : null
    return { key, plan: key ? planName(account.planDisplayName) : null }
  } catch { return { key: null, plan: null } }
}

/**
 * Objetos do cache -> fonte de uso no formato uso/claude-<chave>.json com "via":"cache" (sem conta legível: uso/claude.json). null se a conta for outra, sem data ou sem janela.
 * @param {string | null} cacheText @param {string | null} accountText
 */
function buildFromCache(cacheText, accountText) {
  if (!cacheText) return null
  const cache = JSON.parse(cacheText)
  if (!cache || typeof cache !== 'object') return null
  const cacheAccount = typeof cache.accountUuid === 'string' ? cache.accountUuid : ''
  if (cacheAccount && accountText) {
    const account = JSON.parse(accountText)
    const current = account && typeof account.accountUuid === 'string' ? account.accountUuid : ''
    if (current && current.toLowerCase() !== cacheAccount.toLowerCase()) return null
  }
  const fetched = num(cache.fetchedAtMs)
  if (!fetched || fetched <= 0) return null
  const usage = cache.utilization
  if (!usage || typeof usage !== 'object') return null
  const windows = []
  for (const [key, id, label] of /** @type {const} */ ([['five_hour', '5h', '5 h'], ['seven_day', 'semana', 'Semana']])) {
    const w = usage[key]
    if (!w || typeof w !== 'object') continue
    const v = num(w.utilization_precise) ?? num(w.utilization)
    if (v !== null) windows.push(windowOf(id, label, v, w.resets_at))
  }
  const extra = usage.extra_usage
  if (extra && extra.is_enabled === true && num(extra.utilization) !== null) windows.push(windowOf('gasto', 'Gasto', /** @type {number} */ (num(extra.utilization)), extra.resets_at))
  if (!windows.length) return null
  const { key, plan } = parseAccount(accountText)
  return {
    versao: 1, fonte: key ? `claude-${key}` : 'claude', nome: 'Claude', ...(key ? { conta: key } : {}), ...(plan ? { plano: plan } : {}),
    atualizado: new Date(fetched).toISOString(), via: 'cache', janelas: windows,
  }
}

/** O mais novo pelo "atualizado" (empate: o da status line) @param {any} file @param {any} cache */
function mergeClaude(file, cache) {
  if (!cache) return file || null
  if (!file) return cache
  const a = Date.parse(file.atualizado) || 0
  const b = Date.parse(cache.atualizado) || 0
  return b > a ? cache : file
}

/** Chave da conta de uma leitura do Claude: o campo `conta`; senão o sufixo de `fonte` (claude-<chave>); senão (uso/claude.json de antes) a conta logada agora; '' = desconhecida @param {any} r @param {string | null} current */
function keyOfReading(r, current) {
  if (r && typeof r.conta === 'string' && ACCOUNT_KEY.test(r.conta)) return r.conta
  const suffix = r && typeof r.fonte === 'string' && r.fonte.startsWith('claude-') ? r.fonte.slice(7) : ''
  return ACCOUNT_KEY.test(suffix) ? suffix : current || ''
}

/**
 * A leitura mais nova de cada conta entre as da status line (uso/claude*.json) e a do cache (só da conta logada). No máximo `max`, as mais novas primeiro,
 * uma por conta, com fonte `claude-<chave>`, conta e plano; leitura de conta desconhecida fica como "claude". Empate: a da status line.
 * @param {any[]} files @param {any} cache @param {string | null} current chave da conta logada @param {string | null} currentPlan @param {number} [max]
 */
function mergeByAccount(files, cache, current, currentPlan, max = MAX_CLAUDE) {
  /** @type {{ key: string, r: any, at: number, rank: number }[]} */
  const all = []
  for (const r of files || []) if (r && typeof r === 'object') all.push({ key: keyOfReading(r, current), r, at: Date.parse(r.atualizado) || 0, rank: 0 })
  if (cache) all.push({ key: keyOfReading(cache, current), r: cache, at: Date.parse(cache.atualizado) || 0, rank: 1 })
  /** @type {Map<string, typeof all[number]>} */
  const best = new Map()
  /** @type {Map<string, typeof all[number]>} */
  const planFrom = new Map()
  for (const x of all) {
    const b = best.get(x.key)
    if (!b || x.at > b.at || (x.at === b.at && x.rank < b.rank)) best.set(x.key, x)
    const p = planFrom.get(x.key)
    if (planName(x.r.plano) && (!p || x.at > p.at)) planFrom.set(x.key, x)
  }
  return [...best.values()]
    .sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : 1))
    .slice(0, max)
    .map(({ key, r }) => {
      if (!key) return r
      const plan = key === current && currentPlan ? currentPlan : planName(planFrom.get(key)?.r.plano)
      return r.fonte === `claude-${key}` && r.conta === key && (!plan || r.plano === plan) ? r : { ...r, fonte: `claude-${key}`, conta: key, ...(plan ? { plano: plan } : {}) }
    })
}

/**
 * Fontes válidas da pasta uso/ (no máximo 8 de outras fontes, ordem de nome). As do Claude (claude.json, claude-<chave>.json) voltam à parte
 * em `claudeFiles`, para juntar com o cache por conta; `claude` é a mais nova delas (ou null).
 * @param {string} dir
 */
function readUsageFolder(dir) {
  /** @type {any[]} */
  const sources = []
  /** @type {any[]} */
  const claudeFiles = []
  let names = []
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort() } catch { return { sources, claude: null, claudeFiles } }
  for (const name of names) {
    if (sources.length >= MAX_FILES && claudeFiles.length >= MAX_FILES) break
    const id = name.slice(0, -5)
    if (!SOURCE_ID.test(id)) continue
    try {
      const file = path.join(dir, name)
      if (fs.statSync(file).size > MAX_BYTES) continue
      const obj = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!obj || obj.versao !== 1 || obj.fonte !== id || obj.janelas === null || obj.janelas === undefined) continue
      if (CLAUDE_FILE_ID.test(id)) {
        if (id.length > 6 && obj.conta !== undefined && obj.conta !== id.slice(7)) continue // arquivo claude-<chave> de outra conta: inconsistente
        if (claudeFiles.length < MAX_FILES) claudeFiles.push(obj)
      } else if (sources.length < MAX_FILES) sources.push(obj)
    } catch {}
  }
  const claude = claudeFiles.reduce((best, f) => (!best || (Date.parse(f.atualizado) || 0) > (Date.parse(best.atualizado) || 0) ? f : best), /** @type {any} */ (null))
  return { sources, claude, claudeFiles }
}

/** Como está a status line no settings.json do Claude Code: ours | chained | other | none | error @param {string} settingsFile @param {boolean} hasNode */
function statusLineState(settingsFile, hasNode) {
  let state = 'none'
  /** @type {string | null} */
  let detail = null
  try {
    if (fs.existsSync(settingsFile)) {
      const cfg = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
      const command = cfg && cfg.statusLine && typeof cfg.statusLine.command === 'string' ? cfg.statusLine.command : ''
      if (command.trim()) {
        const norm = command.replace(/\\/g, '/').toLowerCase()
        if (norm.includes('notch/claude/statusline.js')) state = /\s--encadear(\s|$)/.test(norm) ? 'chained' : 'ours'
        else { state = 'other'; detail = command.trim() }
      }
    }
  } catch { state = 'error'; detail = 'settings.json do Claude Code inválido' }
  if ((state === 'none' || state === 'other') && !hasNode) { state = 'error'; detail = 'Node.js não encontrado' }
  return { type: 'usageStatus', state, detail }
}

/**
 * @param {{ paths: ReturnType<typeof import('./paths').notchPaths>, send: (m: object) => void, log: (m: string) => void, nodeExe: () => string | null,
 *           claudeJson?: string, claudeSettings?: string, root: string, spawnImpl?: typeof spawn }} deps
 */
function createUsage({ paths, send, log, nodeExe, claudeJson, claudeSettings, root, spawnImpl = spawn }) {
  const dir = path.join(paths.data, 'uso')
  const jsonFile = claudeJson || process.env.NOTCH_CLAUDE_JSON || path.join(os.homedir(), '.claude.json')
  const settingsFile = claudeSettings || process.env.NOTCH_CLAUDE_SETTINGS || path.join(os.homedir(), '.claude', 'settings.json')
  /** @type {fs.FSWatcher[]} */
  let watchers = []
  /** @type {NodeJS.Timeout | null} */
  let pending = null
  let signatureSent = ''
  let installing = false
  /** cache do ~/.claude.json: só relê quando muda */
  let cacheStamp = ''
  /** @type {any} */
  let cacheResult = null
  let cacheError = ''
  let cacheLogged = 0
  /** conta logada (oauthAccount do ~/.claude.json, lido mesmo sem o cache de uso) */
  let account = { key: /** @type {string | null} */ (null), plan: /** @type {string | null} */ (null) }

  function readCache() {
    try {
      const st = fs.statSync(jsonFile)
      const stamp = `${st.mtimeMs}|${st.size}`
      if (stamp === cacheStamp) return cacheResult
      if (st.size > CLAUDE_JSON_MAX) { noteError('arquivo grande demais'); return cacheResult }
      const scan = scanClaudeJson(fs.readFileSync(jsonFile, 'utf8'))
      if (!scan.complete) { noteError('arquivo incompleto'); return cacheResult } // o Claude Code está gravando: o próximo aviso relê
      cacheStamp = stamp
      account = parseAccount(scan.account)
      cacheResult = buildFromCache(scan.cache, scan.account)
      noteError('')
      const at = cacheResult ? Date.parse(cacheResult.atualizado) : 0
      if (at && at !== cacheLogged) { cacheLogged = at; log(`Uso: cache do Claude Code de ${new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`) }
      return cacheResult
    } catch (e) {
      noteError(e && /** @type {any} */ (e).code === 'ENOENT' ? 'arquivo não encontrado' : `erro ao ler: ${e instanceof Error ? e.name : e}`)
      return cacheResult
    }
  }

  /** Registra o erro do cache uma vez (sem conteúdo do arquivo) @param {string} err */
  function noteError(err) {
    if (err === cacheError) return
    cacheError = err
    if (err && err !== 'arquivo não encontrado') log(`Uso: cache do Claude Code (${err})`)
  }

  /** Lê as fontes e manda se algo mudou (ou sempre, com force) @param {boolean} [force] */
  function update(force = false) {
    try {
      const { sources, claudeFiles } = readUsageFolder(dir)
      const cache = readCache()
      const list = [...mergeByAccount(claudeFiles, cache, account.key, account.plan, MAX_CLAUDE), ...sources].slice(0, MAX_FILES + MAX_CLAUDE)
      const sig = JSON.stringify(list)
      if (!force && sig === signatureSent) return
      signatureSent = sig
      send({ type: 'usage', sources: list })
    } catch (e) { log(`Uso: ${e}`) }
  }

  function schedule() {
    if (pending) return
    pending = setTimeout(() => { pending = null; update() }, DEBOUNCE_MS)
  }

  function sendStatus() {
    send(statusLineState(settingsFile, Boolean(nodeExe())))
  }

  function start() {
    if (watchers.length) return
    try { fs.mkdirSync(dir, { recursive: true }) } catch {}
    try { watchers.push(fs.watch(dir, schedule)) } catch (e) { log(`Uso (vigia): ${e}`) }
    // Pasta do ~/.claude.json: só o nome do arquivo interessa (o Claude Code grava num temporário e renomeia)
    const base = path.basename(jsonFile)
    try { watchers.push(fs.watch(path.dirname(jsonFile), (_e, name) => { if (!name || String(name) === base) schedule() })) } catch (e) { log(`Uso (vigia do cache): ${e}`) }
    update(true)
    sendStatus()
  }

  function stop() {
    for (const w of watchers) w.close()
    watchers = []
    if (pending) { clearTimeout(pending); pending = null }
    signatureSent = ''
  }

  /** node instalar-statusline.js [--remover]; manda o estado novo ao terminar @param {boolean} remove */
  function install(remove) {
    if (installing) return
    const node = nodeExe()
    if (!node) { send({ type: 'usageStatus', state: 'error', detail: 'Node.js não encontrado' }); return }
    installing = true
    const script = path.join(root, 'notch', 'claude', 'instalar-statusline.js')
    try {
      // Raiz estável (a pasta "atual" do pacote, ou o clone) e o lançador de node: é isso que a status line grava no settings.json
      const appDir = process.env.NOTCH_APP_DIR || root
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', NOTCH_APP_DIR: appDir, NOTCH_NODE_CMD: path.join(appDir, 'notch', 'claude', 'notch-node') }
      const child = spawnImpl(node, [script, ...(remove ? ['--remover'] : [])], { stdio: 'ignore', env })
      const done = () => { installing = false; sendStatus(); update(true) }
      child.on('exit', (code) => { if (code) log(`Uso: instalar-statusline saiu com ${code}`); done() })
      child.on('error', (e) => { log(`Uso (instalar): ${e.message}`); done() })
    } catch (e) { installing = false; log(`Uso (instalar): ${e}`) }
  }

  /** Mensagens usageStatus e usageInstall @param {any} msg */
  function handle(msg) {
    if (msg.type === 'usageStatus') { update(true); sendStatus() }
    else if (msg.type === 'usageInstall') install(Boolean(msg.remove))
  }

  return { start, stop, update, handle, get running() { return watchers.length > 0 } }
}

module.exports = { createUsage, scanClaudeJson, buildFromCache, mergeClaude, mergeByAccount, parseAccount, accountKey, readUsageFolder, statusLineState, resetIso }
