// @ts-check
'use strict'
// Diagnóstico do notch no Linux: o que ele enxerga do Claude Code e do sistema, num texto para colar numa conversa.
//   notch.sh --diagnostico        (ou: node notch2/linux/diagnostico.js)
// SÓ LEITURA: não grava nem apaga nada e não imprime token, e-mail, id de conta, projeto, título de janela, usuário nem nome da máquina:
// a saída inteira passa por redact() e o log só mostra as linhas da lista de permissão (safeLogLine).
// O desktop (sessão, gerenciador de janelas, telas, janela do notch) vem de diag-desktop.js.
// Mesmas fontes do host: sessões = <dados>/claude/*.json (hook), uso = <dados>/uso/claude*.json (status line, um arquivo por conta) e ~/.claude.json (cache).
// Testes: NOTCH_CLAUDE_JSON e NOTCH_CLAUDE_SETTINGS trocam os arquivos do Claude Code (como em usage.js).

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { notchPaths } = require('./paths')
const { scanClaudeJson, buildFromCache, mergeByAccount, parseAccount, readUsageFolder, statusLineState } = require('./usage')
const { findClaudeCli } = require('./chat')
const { readInstall, installLine } = require('./install-info')
const { desktopReport } = require('./diag-desktop')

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

/**
 * Lista de permissão do log: [formato da mensagem inteira, o que sai no lugar (padrão: a própria mensagem)].
 * O log tem nome de projeto, de app e de tela: mensagem que não casa aqui NÃO é impressa. Mensagem nova útil no diagnóstico: acrescentar,
 * sem deixar passar texto livre (só número, palavra fixa ou nome de código).
 * @type {[RegExp, ((m: RegExpExecArray) => string)?][]}
 */
const LOG_ALLOWED = [
  [/^notch-linux [\w.-]+ iniciando \(electron [\d.]+, chrome [\d.]+, DISPLAY=(.*)\)$/, (m) => m[0].replace(/DISPLAY=.*$/, `DISPLAY=${safeDisplay(m[1])})`)],
  [/^notch-linux encerrado$/],
  [/^reabrir pedido por outra instância$/],
  [/^WM: (?:nenhum|[\w .()-]{1,40}) \(\w+\); compositor: (?:sim|não); i3 ipc: (.+)$/, (m) => m[0].replace(/i3 ipc: .+$/, `i3 ipc: ${m[1] === '-' ? 'não' : 'sim'}`)],
  [/^janela (?:notch|dock) \d+ \(0x[\da-f]+\) mapeada em (?:sem WM|[\w .()-]{1,40}), (?:transparente|opaca)$/],
  [/^i3: janela \d+ não apareceu para o comando "[a-z\d ,-]+"$/],
  [/^i3: não consegui aplicar sticky\/border none$/],
  [/^Claude: hooks (ok|PROBLEMA)\b/, (m) => `Claude: hooks ${m[1]}`],
  [/^Som: (?:pactl|wpctl|sem pactl\/wpctl); brilho: (?:[\w:.-]+|sem backlight); GPU: (?:sem )?nvidia-smi$/],
  [/^Som: sem pactl nem wpctl no PATH; volume fica indisponível$/],
  [/^Os dois \(segunda janela\): (?:disponível|desligado)$/],
  [/^Dock: (?:a janela do dock foi fechada de fora|janela (?:criada|destruída|do dock aberta))$/],
  [/^Dock: (?:a janela do dock caiu de novo|a interface [a-zã ,\d]{1,70}); voltando para Notch só na memória$/],
  [/^Reserva: (?:\d+ px na base da tela \(\w+\)|espaço devolvido)$/],
  [/^Reserva: a tela do notch não encosta na base da tela X; o strut não funcionaria \(sem reserva\)$/],
  [/^Reserva: o gerenciador de janelas não aceitou$/],
  [/^Painéis: topo \d+ px, base \d+ px$/],
  [/^Limites do desktop: dock (?:sim|não), reserva (?:sim|não)$/],
  [/^Reserva \(i3\): gaps de baixo devolvido para \d+ \(sobrou de uma execução anterior\)$/],
  [/^Tela cheia na tela do notch: (?:sim|não)$/],
  [/^Modo Jogo: (?:ligado|desligado)$/],
  [/^Sono: \w+ → \w+$/],
  [/^ponteiro: voltou para -?\d+,-?\d+ \(o WM o levou para -?\d+,-?\d+ ao trocar o foco\)$/],
  [/^renderer (?:do dock )?caiu \([\w-]+\)(?:: recarregando)?$/],
  [/^mensagem da interface ignorada: \w{1,40}$/],
  [/^atualização: instalada [\d.?]+, última [\d.?]+(?: \(nova\))?$/],
  [/^atualização: o instalador terminou \(código -?\d+\)$/],
  // Erros: só a área e o tipo ou código; o texto do erro pode ter caminho ou nome
  [/^(X11|WM_HINTS|teclado|devolver foco|mostrar janela|opaque\.css|i3|Reserva|Reserva \(i3\)|Reserva \(i3, eventos\)|Tela cheia|Tela cheia \(dock\)|Dock|Dock \((?:status|mostrar|destruir)\)|Posição|Painéis|Arrastar|Telas|Ajustes|Controles|Sistema|Mídia|Rede|Bluetooth|Som|Agentes|Uso|Apps|claude|batimento|encerrar): (.+)$/, (m) => {
    const kind = /\b(?:E[A-Z]{4,}|[A-Z][A-Za-z]{0,30}Error)\b/.exec(m[2])
    return kind ? `${m[1]}: ${kind[0]} (detalhe omitido)` : ''
  }],
]

/** DISPLAY local (":0") sai como está; o de outra máquina tem nome ou endereço de rede @param {string | undefined} display */
function safeDisplay(display) {
  if (!display) return '-'
  return /^:\d+(\.\d+)?$/.test(display) ? display : '(de outra máquina)'
}

/** Linha do log pronta para imprimir, ou null se não está na lista de permissão @param {string} line @returns {string | null} */
function safeLogLine(line) {
  const parts = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) (.*)$/.exec(line)
  if (!parts) return null
  for (const [pattern, show] of LOG_ALLOWED) {
    const m = pattern.exec(parts[2])
    if (!m) continue
    const text = show ? show(m) : m[0]
    return text ? `${parts[1]} ${text}` : null
  }
  return null
}

/** Últimas linhas do log do notch que podem ser impressas @param {string} file */
function logTail(file) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)
    const safe = lines.map(safeLogLine)
    const allowed = safe.filter((l) => l !== null)
    const shown = allowed.slice(-LOG_LINES)
    // omitidas = as do trecho mostrado (da primeira linha impressa até o fim)
    const from = allowed.length > LOG_LINES ? safe.indexOf(shown[0]) : 0
    const omitted = safe.slice(from).filter((l) => l === null).length
    return [...shown.map((l) => `  ${l.slice(0, 220)}`), ...(omitted ? [`  (${omitted} ${omitted === 1 ? 'linha omitida' : 'linhas omitidas'}: podem ter dado pessoal; o log inteiro só fica na sua máquina)`] : [])]
  } catch { return ['  (sem log ainda)'] }
}

/** Nomes que não identificam ninguém: usuário do live CD e nome de máquina padrão. Trocá-los só estragaria "Linux Mint" ou "ubuntu:GNOME" */
const COMMON_NAMES = new Set(['arch', 'archlinux', 'cachyos', 'debian', 'elementary', 'endeavouros', 'fedora', 'gentoo', 'kali', 'kubuntu', 'linux', 'linuxmint', 'live', 'liveuser', 'localhost', 'lubuntu', 'manjaro', 'mint', 'nixos', 'opensuse', 'pop', 'pop-os', 'root', 'ubuntu', 'user', 'xubuntu', 'zorin'])

/**
 * Tira do texto quem é a pessoa: a pasta pessoal vira ~, o usuário vira <usuário> e a máquina vira <máquina> (só palavras inteiras).
 * @param {string} text @param {{ home: string, user: string, host: string }} who
 */
function redact(text, { home, user, host }) {
  let out = text
  for (const h of new Set([home, home.replace(/\\/g, '/')])) if (h.length > 1) out = out.split(h).join('~')
  /** @type {[string, string][]} */
  const names = [[host, '<máquina>'], [host.split('.')[0], '<máquina>'], [user, '<usuário>']]
  names.sort((a, b) => b[0].length - a[0].length) // o maior primeiro: a máquina costuma conter o nome do usuário ("ana-notebook")
  for (const [name, label] of names) {
    if (!name || COMMON_NAMES.has(name.toLowerCase())) continue
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // "gustavo-notch" é a pasta do programa, igual para todo mundo: não é o nome de quem usa
    const keep = name.toLowerCase() === 'gustavo' ? '(?!-notch)' : ''
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])${keep}`, 'giu'), label)
  }
  return out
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
  L.push(`  sessão: ${env.XDG_SESSION_TYPE || '?'} (Wayland não funciona); desktop: ${env.XDG_CURRENT_DESKTOP || '?'}; DISPLAY=${safeDisplay(env.DISPLAY)}; WAYLAND_DISPLAY=${env.WAYLAND_DISPLAY || '-'}`)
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

/** Usuário do sistema (vazio se o sistema não souber) */
function systemUser() {
  try { return os.userInfo().username } catch { return process.env.USER || '' }
}

/**
 * O texto do `--diagnostico`: report() e o desktop, sem dado pessoal.
 * @param {Parameters<typeof report>[0] & { user?: string, host?: string, desktop?: () => Promise<string> }} [opts] só os testes trocam
 */
async function fullReport(opts = {}) {
  const text = `${report(opts)}\n\n${await (opts.desktop || desktopReport)()}`
  return redact(text, { home: opts.home || os.homedir(), user: opts.user ?? systemUser(), host: opts.host ?? os.hostname() })
}

module.exports = { report, fullReport, redact, safeLogLine, summaryLine, span, ago, until, hooksState, cacheState }

// Sai na hora: uma conexão X pendurada não segura o terminal
if (require.main === module) fullReport().then((text) => process.stdout.write(`${text}\n`, () => process.exit(0)))
