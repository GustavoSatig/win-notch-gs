// @ts-check
'use strict'
// Diagnóstico do notch no Linux: o que ele enxerga do Claude Code e do sistema, num texto para colar numa conversa.
//   notch.sh --diagnostico        (ou: node notch2/linux/diagnostico.js)
// SÓ LEITURA: não grava nem apaga nada e não imprime token, e-mail, id de conta nem caminho de projeto.
// Mesmas fontes do host: sessões = <dados>/claude/*.json (hook), uso = <dados>/uso/claude*.json (status line, um arquivo por conta) e ~/.claude.json (cache).
// Testes: NOTCH_CLAUDE_JSON e NOTCH_CLAUDE_SETTINGS trocam os arquivos do Claude Code (como em usage.js).

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { notchPaths } = require('./paths')
const { scanClaudeJson, buildFromCache, mergeByAccount, parseAccount, readUsageFolder, statusLineState } = require('./usage')
const { findClaudeCli } = require('./chat')
const { readInstall, installLine } = require('./install-info')

const HOOK_MARK = 'notch/claude/hook.js'
const SESSION_STALE_MS = 6 * 3600 * 1000
const USAGE_STALE_MS = 60 * 60 * 1000
const CLAUDE_JSON_MAX = 32 * 1024 * 1024
const LOG_LINES = 12
const SESSION_LINES = 8

/** Duração curta: "40 s", "12 min", "2 h 5 min", "3 dias" @param {number} ms */
function span(ms) {
  const s = Math.round(Math.abs(ms) / 1000)
  if (s < 90) return `${s} s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 48) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`
  return `${Math.round(h / 24)} dias`
}

/** "há 5 min" a partir de uma data ISO @param {unknown} iso @param {number} now */
function ago(iso, now) {
  const t = Date.parse(String(iso))
  if (!Number.isFinite(t)) return 'data inválida'
  return now - t < 1000 ? 'agora' : `há ${span(now - t)}`
}

/** "em 2 h" ou "já passou (3 h atrás)" @param {unknown} iso @param {number} now */
function until(iso, now) {
  const t = Date.parse(String(iso))
  if (!Number.isFinite(t)) return 'sem horário'
  return t > now ? `em ${span(t - now)}` : `já passou (${span(now - t)} atrás)`
}

/** Quantos eventos do settings.json chamam o hook do notch e se o hook.js apontado existe. Nunca lança. @param {string} settingsFile */
function hooksState(settingsFile) {
  try {
    if (!fs.existsSync(settingsFile)) return { ok: false, text: 'settings.json não existe (os hooks não foram instalados)' }
    const cfg = JSON.parse(fs.readFileSync(settingsFile, 'utf8'))
    const hooks = cfg && typeof cfg.hooks === 'object' && cfg.hooks && !Array.isArray(cfg.hooks) ? cfg.hooks : {}
    let events = 0
    /** @type {Set<string>} */
    const missing = new Set()
    for (const groups of Object.values(hooks)) {
      let hit = false
      for (const g of Array.isArray(groups) ? groups : []) {
        for (const h of g && Array.isArray(g.hooks) ? g.hooks : []) {
          const cmd = String((h && h.command) || '').replace(/\\/g, '/')
          if (!cmd.toLowerCase().includes(HOOK_MARK)) continue
          hit = true
          const m = /"([^"]*notch\/claude\/hook\.js)"/i.exec(cmd)
          if (m && !fs.existsSync(m[1])) missing.add(m[1])
        }
      }
      if (hit) events++
    }
    if (!events) return { ok: false, text: 'nenhum hook do notch no settings.json (rode o instalador de novo)' }
    if (missing.size) return { ok: false, text: `${events} eventos, mas o hook.js apontado NÃO existe: ${[...missing][0]} (pasta movida? rode o instalador de novo)` }
    return { ok: true, text: `${events} eventos apontando para um hook.js que existe` }
  } catch (e) {
    return { ok: false, text: `settings.json ilegível (${e instanceof Error ? e.name : 'erro'})` }
  }
}

/**
 * Cache de uso do ~/.claude.json: { text, usage, account } (usage = fonte no formato do host ou null; account = conta logada: só a chave-hash e o plano)
 * @param {string} jsonFile
 */
function cacheState(jsonFile) {
  const none = { key: null, plan: null }
  try {
    const st = fs.statSync(jsonFile)
    if (st.size > CLAUDE_JSON_MAX) return { text: 'arquivo grande demais (acima de 32 MB), ignorado', usage: null, account: none }
    const scan = scanClaudeJson(fs.readFileSync(jsonFile, 'utf8'))
    if (!scan.complete) return { text: 'arquivo incompleto (o Claude Code estava gravando)', usage: null, account: none }
    const account = parseAccount(scan.account)
    if (!scan.cache) return { text: 'sem cachedUsageUtilization (o Claude Code ainda não consultou o uso nesta conta)', usage: null, account }
    const usage = buildFromCache(scan.cache, scan.account)
    if (!usage) return { text: 'cache de OUTRA conta, ou sem data/janelas: descartado', usage: null, account }
    return { text: 'lido', usage, account }
  } catch (e) {
    return { text: e && /** @type {any} */ (e).code === 'ENOENT' ? 'arquivo não existe' : `ilegível (${e instanceof Error ? e.name : 'erro'})`, usage: null, account: none }
  }
}

/** Linhas das janelas de uma fonte de uso @param {any} src @param {number} now */
function windowLines(src, now) {
  const out = []
  for (const w of Array.isArray(src && src.janelas) ? src.janelas : []) {
    out.push(`    ${w.rotulo || w.id}: ${w.uso}%, volta ${until(w.volta, now)}`)
  }
  return out
}

/** Sessões do hook: sem apagar nada (o host apaga as de mais de 6 h; aqui só conta) @param {string} folder @param {number} now */
function sessionLines(folder, now) {
  /** @type {{ id: string, estado: string, origem: string, at: number }[]} */
  const list = []
  let names = []
  try { names = fs.readdirSync(folder).filter((n) => n.endsWith('.json')) } catch { return ['  pasta claude/ não existe: nenhum hook gravou nada ainda'] }
  for (const name of names) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'))
      if (!d || typeof d.id !== 'string') continue
      const at = Date.parse(d.atualizado)
      list.push({ id: d.id, estado: String(d.estado || '?'), origem: String(d.origem || d.entrada || '?'), at: Number.isFinite(at) ? at : 0 })
    } catch {}
  }
  list.sort((a, b) => b.at - a.at)
  const old = list.filter((s) => now - s.at > SESSION_STALE_MS).length
  const out = [`  ${list.length} ${list.length === 1 ? 'sessão' : 'sessões'}${old ? ` (${old} com mais de 6 h: o notch apaga sozinho)` : ''}`]
  for (const s of list.slice(0, SESSION_LINES)) out.push(`    ${s.id.slice(0, 8)}  ${s.estado}  origem=${s.origem}  atualizada ${s.at ? ago(new Date(s.at).toISOString(), now) : 'sem data'}`)
  if (list.length > SESSION_LINES) out.push(`    ... e mais ${list.length - SESSION_LINES}`)
  return out
}

/** O notch está rodando? Pelo pid e pelo batimento (notch2.vivo, a cada 5 s) @param {ReturnType<typeof notchPaths>} paths @param {number} now */
function runningLine(paths, now) {
  let pid = 0
  try { pid = Number(fs.readFileSync(paths.pid, 'utf8').trim()) } catch {}
  let alive = false
  if (pid > 0) { try { process.kill(pid, 0); alive = true } catch (e) { alive = Boolean(e && /** @type {any} */ (e).code === 'EPERM') } }
  let beat = 'sem batimento (o módulo Claude do notch está desligado ou o notch não abriu)'
  try { beat = `batimento ${ago(fs.readFileSync(paths.heartbeat, 'utf8').trim(), now)}` } catch {}
  return `  ${alive ? `rodando (pid ${pid})` : pid ? `pid ${pid} não existe mais: o notch não está aberto` : 'sem arquivo de pid: o notch nunca abriu aqui'}; ${beat}`
}

/** Últimas linhas do log do notch @param {string} file */
function logTail(file) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)
    return lines.slice(-LOG_LINES).map((l) => `  ${l.slice(0, 220)}`)
  } catch { return ['  (sem log ainda)'] }
}

/**
 * Relatório completo (texto).
 * @param {{ env?: NodeJS.ProcessEnv, home?: string, dataDir?: string, now?: number, version?: string, appDir?: string }} [opts] só os testes trocam
 */
function report(opts = {}) {
  const env = opts.env || process.env
  const home = opts.home || os.homedir()
  const now = opts.now ?? Date.now()
  const paths = opts.dataDir ? notchPaths(opts.dataDir) : notchPaths()
  const settingsFile = env.NOTCH_CLAUDE_SETTINGS || path.join(home, '.claude', 'settings.json')
  const jsonFile = env.NOTCH_CLAUDE_JSON || path.join(home, '.claude.json')
  let version = opts.version || '?'
  if (!opts.version) { try { version = require('./package.json').version } catch {} }

  const L = []
  L.push(`Notch Linux ${version}: diagnóstico (${new Date(now).toISOString()})`)
  L.push('')
  L.push('Sistema')
  L.push(`  sessão: ${env.XDG_SESSION_TYPE || '?'} (Wayland não funciona); desktop: ${env.XDG_CURRENT_DESKTOP || '?'}; DISPLAY=${env.DISPLAY || '-'}; WAYLAND_DISPLAY=${env.WAYLAND_DISPLAY || '-'}`)
  L.push(`  node ${process.version}; ${process.platform} ${process.arch}`)
  const appDir = opts.appDir || path.resolve(env.NOTCH_APP_DIR || path.join(__dirname, '..', '..'))
  L.push(`  ${installLine(readInstall(appDir), appDir)}`)
  L.push(`  pasta de dados: ${paths.data}`)
  L.push(runningLine(paths, now).replace(/^ {2}/, '  notch: '))
  L.push('')
  L.push('Claude Code')
  let cli = null
  try { cli = findClaudeCli(env) } catch {}
  L.push(`  comando claude: ${cli ? 'achado' : 'NÃO achado no PATH (a aba Chat não funciona)'}`)
  if (env.CLAUDE_CONFIG_DIR) L.push(`  CLAUDE_CONFIG_DIR está definido: o notch NÃO lê essa pasta (hooks e uso olham só ~/.claude e ~/.claude.json)`)
  const hooks = hooksState(settingsFile)
  L.push(`  hooks: ${hooks.ok ? 'ok' : 'PROBLEMA'}: ${hooks.text}`)
  const sl = statusLineState(settingsFile, true)
  const slText = { ours: 'instalada (do notch)', chained: 'instalada (encadeada com a sua)', other: 'é de outro programa (o notch não recebe o uso por ela)', none: 'não instalada (opcional: Ajustes › Claude › Uso da IA)', error: `erro: ${sl.detail || '?'}` }
  L.push(`  status line: ${/** @type {Record<string, string>} */ (slText)[sl.state] || sl.state}`)
  L.push(...sessionLines(paths.claude, now))
  L.push('')
  L.push('Uso do limite')
  const { claude, claudeFiles } = readUsageFolder(path.join(paths.data, 'uso'))
  const cache = cacheState(jsonFile)
  // Cada conta do Claude (chave = hash da organização, nunca o id) tem o seu arquivo e a sua linha no chip
  L.push(claude
    ? `  status line (uso/claude*.json): ${claudeFiles.length} ${claudeFiles.length === 1 ? 'arquivo' : 'arquivos (um por conta)'}, o mais novo atualizado ${ago(claude.atualizado, now)}`
    : '  status line (uso/claude.json): sem arquivo')
  if (claude) L.push(...windowLines(claude, now))
  L.push(`  cache (~/.claude.json): ${cache.text}${cache.usage ? `, atualizado ${ago(cache.usage.atualizado, now)}` : ''}`)
  if (cache.usage) L.push(...windowLines(cache.usage, now))
  const merged = mergeByAccount(claudeFiles, cache.usage, cache.account.key, cache.account.plan)
  if (!merged.length) L.push('  valendo: nada (o chip de uso fica vazio)')
  for (const [i, m] of merged.entries()) {
    const stale = now - (Date.parse(m.atualizado) || 0) > USAGE_STALE_MS
    L.push(`  valendo${merged.length > 1 ? ` (conta ${i + 1})` : ''}: ${m.via === 'cache' ? 'o cache' : 'a status line'}, ${ago(m.atualizado, now)}${stale ? ' (o notch avisa "pode estar desatualizado" depois de 1 h)' : ''}`)
  }
  L.push('')
  L.push(`Log (últimas ${LOG_LINES} linhas)`)
  L.push(...logTail(paths.log))
  return L.join('\n')
}

/**
 * Uma linha para o log de partida: o essencial do Claude Code (sem caminho de projeto nem conta). Nunca lança.
 * @param {{ env?: NodeJS.ProcessEnv, home?: string }} [opts] só os testes trocam
 */
function summaryLine(opts = {}) {
  try {
    const env = opts.env || process.env
    const home = opts.home || os.homedir()
    const settingsFile = env.NOTCH_CLAUDE_SETTINGS || path.join(home, '.claude', 'settings.json')
    const jsonFile = env.NOTCH_CLAUDE_JSON || path.join(home, '.claude.json')
    const hooks = hooksState(settingsFile)
    const cache = cacheState(jsonFile)
    return `Claude: hooks ${hooks.ok ? 'ok' : `PROBLEMA (${hooks.text})`}; status line: ${statusLineState(settingsFile, true).state}; cache de uso (~/.claude.json): ${cache.usage ? 'lido' : cache.text}${env.CLAUDE_CONFIG_DIR ? '; CLAUDE_CONFIG_DIR definido e ignorado' : ''}`
  } catch (e) { return `Claude: diagnóstico falhou (${e instanceof Error ? e.name : e})` }
}

module.exports = { report, summaryLine, span, ago, until, hooksState, cacheState }

if (require.main === module) process.stdout.write(`${report()}\n`)
