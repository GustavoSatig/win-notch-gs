// @ts-check
'use strict'
// Apps instalados pelos arquivos .desktop (o "Menu Iniciar" do Linux), para a aba Apps e o dock.
//   Pastas (a primeira ganha quando o mesmo id aparece em duas): $XDG_DATA_HOME/applications (~/.local/share/applications),
//   cada $XDG_DATA_DIRS/applications (/usr/local/share e /usr/share) e as do flatpak (usuário e sistema).
//   Id do app = caminho dentro de applications/ com "/" virando "-" (regra da especificação), ex.: org.gnome.Terminal.desktop.
//   Fica fora: Type diferente de Application, NoDisplay, Hidden e OnlyShowIn/NotShowIn que não casam com $XDG_CURRENT_DESKTOP.
//   Nome: Name[pt_BR] > Name[pt] > Name. Ícone: caminho absoluto, ou o tema hicolor (tamanho mais perto de 64, depois scalable),
//   ou /usr/share/pixmaps. PNG e SVG viram data URL (no máximo 512 KB); XPM não.
//   Abrir: gtk-launch <id> (a especificação: o próprio sistema monta o Exec); sem gtk-launch, o Exec sem os códigos %f/%u...
// Janela -> app: StartupWMClass, o id do .desktop ou o executável casando com a classe ou a instância do WM_CLASS.

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { spawn } = require('node:child_process')

const ICON_SIZES = [64, 48, 72, 96, 128, 256, 32, 24, 22, 16, 512]
const ICON_MAX_BYTES = 512 * 1024
const LIST_MS = 10 * 60 * 1000 // lista guardada por 10 min (ou até uma pasta mudar de data)

/**
 * @typedef {{ id: string, name: string, icon: string | null, exec: string, wmClass: string | null, terminal: boolean, file: string }} DesktopApp
 */

/**
 * Lê a seção [Desktop Entry] de um .desktop (só ela).
 * @param {string} text
 * @returns {Record<string, string>}
 */
function parseDesktopEntry(text) {
  /** @type {Record<string, string>} */
  const out = {}
  let inEntry = false
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    if (line.startsWith('[')) { inEntry = line === '[Desktop Entry]'; continue }
    if (!inEntry) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    if (!(key in out)) out[key] = unescapeValue(line.slice(eq + 1).trim())
  }
  return out
}

/** \s \n \t \r \\ da especificação @param {string} v */
function unescapeValue(v) {
  return v.replace(/\\([sntr\\])/g, (_m, c) => ({ s: ' ', n: '\n', t: '\t', r: '\r', '\\': '\\' })[/** @type {'s'} */ (c)])
}

/** Valor localizado: chave[pt_BR] > chave[pt] > chave @param {Record<string, string>} e @param {string} key @param {string} [lang] ex.: pt_BR.UTF-8 */
function localized(e, key, lang = process.env.LANG || '') {
  const full = lang.split('.')[0].split('@')[0]
  const short = full.split('_')[0]
  return (full && e[`${key}[${full}]`]) || (short && e[`${key}[${short}]`]) || e[key] || ''
}

/** Lista "a;b;" da especificação @param {string | undefined} v */
const listOf = (v) => String(v || '').split(';').map((s) => s.trim()).filter(Boolean)

/**
 * Entrada vira app (ou null se não aparece no menu).
 * @param {Record<string, string>} e @param {string} id @param {string} file @param {{ desktop?: string, lang?: string }} [env]
 * @returns {DesktopApp | null}
 */
function toApp(e, id, file, env = {}) {
  if ((e.Type || 'Application') !== 'Application') return null
  if (e.NoDisplay === 'true' || e.Hidden === 'true') return null
  const desktops = listOf(env.desktop).map((d) => d.toLowerCase())
  const only = listOf(e.OnlyShowIn).map((d) => d.toLowerCase())
  const not = listOf(e.NotShowIn).map((d) => d.toLowerCase())
  if (only.length && !only.some((d) => desktops.includes(d))) return null
  if (not.some((d) => desktops.includes(d))) return null
  const name = localized(e, 'Name', env.lang)
  if (!name || !e.Exec) return null
  return { id, name, icon: e.Icon || null, exec: e.Exec, wmClass: e.StartupWMClass || null, terminal: e.Terminal === 'true', file }
}

/**
 * Pastas de dados (para applications/ e icons/), na ordem de prioridade.
 * @param {Record<string, string | undefined>} [env] @param {string} [home]
 */
function dataDirs(env = process.env, home = os.homedir()) {
  const user = env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  const system = String(env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':').filter(Boolean)
  const flatpak = [path.join(user, 'flatpak', 'exports', 'share'), '/var/lib/flatpak/exports/share']
  return [...new Set([user, ...system, ...flatpak])]
}

/**
 * Varre os .desktop de todas as pastas (a primeira ganha por id).
 * @param {string[]} dirs pastas de dados @param {{ desktop?: string, lang?: string }} [env]
 * @param {{ readdirSync: typeof fs.readdirSync, readFileSync: typeof fs.readFileSync }} [io]
 * @returns {DesktopApp[]}
 */
function scanApps(dirs, env = {}, io = fs) {
  /** @type {Map<string, DesktopApp | null>} */
  const byId = new Map()
  for (const dir of dirs) {
    const root = path.join(dir, 'applications')
    /** @param {string} sub */
    const walk = (sub, depth = 0) => {
      let entries
      try { entries = io.readdirSync(path.join(root, sub), { withFileTypes: true }) } catch { return }
      for (const ent of entries) {
        const rel = sub ? `${sub}/${ent.name}` : ent.name
        if (ent.isDirectory() && depth < 3) { walk(rel, depth + 1); continue }
        if (!ent.name.endsWith('.desktop')) continue
        const id = rel.replace(/\//g, '-')
        if (byId.has(id)) continue // pasta de prioridade maior já decidiu (inclusive para esconder)
        const file = path.join(root, rel)
        try { byId.set(id, toApp(parseDesktopEntry(String(io.readFileSync(file, 'utf8'))), id, file, env)) } catch { byId.set(id, null) }
      }
    }
    walk('')
  }
  return [...byId.values()].filter((a) => a !== null).sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Arquivo do ícone: caminho absoluto, tema hicolor (tamanhos perto de 64, depois scalable) ou pixmaps. null se não achar.
 * @param {string | null} icon @param {string[]} dirs @param {(p: string) => boolean} [exists]
 */
function resolveIcon(icon, dirs, exists = fs.existsSync) {
  if (!icon) return null
  if (path.isAbsolute(icon)) return /\.(png|svg)$/i.test(icon) && exists(icon) ? icon : null
  const base = icon.replace(/\.(png|svg|xpm)$/i, '')
  for (const dir of dirs) {
    for (const size of ICON_SIZES) {
      const p = path.join(dir, 'icons', 'hicolor', `${size}x${size}`, 'apps', `${base}.png`)
      if (exists(p)) return p
    }
    const svg = path.join(dir, 'icons', 'hicolor', 'scalable', 'apps', `${base}.svg`)
    if (exists(svg)) return svg
  }
  for (const dir of [...dirs.map((d) => path.join(d, 'pixmaps')), '/usr/share/pixmaps']) {
    for (const ext of ['png', 'svg']) {
      const p = path.join(dir, `${base}.${ext}`)
      if (exists(p)) return p
    }
  }
  return null
}

/** Arquivo do ícone -> data URL (PNG ou SVG; grande demais ou outro formato = null) @param {string} file @param {typeof fs.readFileSync} [read] */
function iconDataUrl(file, read = fs.readFileSync) {
  const mime = /\.svg$/i.test(file) ? 'image/svg+xml' : /\.png$/i.test(file) ? 'image/png' : null
  if (!mime) return null
  try {
    const bytes = /** @type {Buffer} */ (read(file))
    if (!bytes.length || bytes.length > ICON_MAX_BYTES) return null
    return `data:${mime};base64,${bytes.toString('base64')}`
  } catch { return null }
}

/** Nomes que uma janela pode ter para este app (minúsculos) @param {DesktopApp} app */
function appClassNames(app) {
  const names = new Set()
  if (app.wmClass) names.add(app.wmClass.toLowerCase())
  const id = app.id.replace(/\.desktop$/, '').toLowerCase()
  names.add(id)
  const last = id.split('.').pop()
  if (last) names.add(last)
  const bin = execArgs(app.exec)[0]
  if (bin) names.add(path.basename(bin).toLowerCase())
  return names
}

/**
 * Índice classe -> id do app, para achar o app de uma janela. Quem declara StartupWMClass ganha dos palpites.
 * @param {DesktopApp[]} apps
 */
function classIndex(apps) {
  /** @type {Map<string, string>} */ const strong = new Map()
  /** @type {Map<string, string>} */ const weak = new Map()
  for (const a of apps) {
    if (a.wmClass && !strong.has(a.wmClass.toLowerCase())) strong.set(a.wmClass.toLowerCase(), a.id)
    for (const n of appClassNames(a)) if (!weak.has(n)) weak.set(n, a.id)
  }
  return { strong, weak }
}

/** App de uma janela pelo WM_CLASS (classe primeiro, depois a instância) ou null @param {ReturnType<typeof classIndex>} idx @param {{ cls: string, instance: string }} w */
function appForWindow(idx, w) {
  const keys = [w.cls, w.instance].map((s) => String(s || '').toLowerCase()).filter(Boolean)
  for (const k of keys) { const id = idx.strong.get(k); if (id) return id }
  for (const k of keys) { const id = idx.weak.get(k); if (id) return id }
  return null
}

/**
 * Exec da especificação -> argumentos (aspas duplas, barra invertida; sem os códigos %f %F %u %U %i %c %k; %% vira %).
 * @param {string} exec
 */
function execArgs(exec) {
  const args = []
  let cur = ''
  let quoted = false
  let has = false
  const s = String(exec || '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '\\' && i + 1 < s.length) { cur += s[++i]; continue }
      if (c === '"') { quoted = false; continue }
      cur += c
      continue
    }
    if (c === '"') { quoted = true; has = true; continue }
    if (c === ' ' || c === '\t') { if (has || cur) { args.push(cur); cur = ''; has = false } continue }
    cur += c
  }
  if (has || cur) args.push(cur)
  return args.map((a) => a.replace(/%%/g, '\u0000')).filter((a) => !/^%[fFuUdDnNickvm]$/.test(a)).map((a) => a.replace(/%[fFuUdDnNickvm]/g, '').replace(/\u0000/g, '%')).filter(Boolean)
}

/**
 * Lista guardada de apps e ações (abrir, ícone).
 * @param {{ log: (m: string) => void, env?: Record<string, string | undefined>, home?: string, pathVar?: string,
 *           exists?: (p: string) => boolean, spawnImpl?: typeof spawn, now?: () => number }} deps
 */
function createApps({ log, env = process.env, home = os.homedir(), pathVar = process.env.PATH, exists = fs.existsSync, spawnImpl = spawn, now = Date.now }) {
  const dirs = dataDirs(env, home)
  /** @type {DesktopApp[]} */ let apps = []
  /** @type {Map<string, DesktopApp>} */ let byId = new Map()
  let idx = classIndex([])
  let readAt = 0
  let stamp = ''

  /** Datas das pastas applications/ (mudou = instalou ou removeu algo) */
  function folderStamp() {
    return dirs.map((d) => { try { return fs.statSync(path.join(d, 'applications')).mtimeMs } catch { return 0 } }).join('|')
  }

  /** Relê se passou o tempo ou alguma pasta mudou @param {boolean} [force] */
  function refresh(force = false) {
    const s = folderStamp()
    if (!force && apps.length && now() - readAt < LIST_MS && s === stamp) return false
    try {
      apps = scanApps(dirs, { desktop: env.XDG_CURRENT_DESKTOP, lang: env.LANG })
      byId = new Map(apps.map((a) => [a.id, a]))
      idx = classIndex(apps)
      readAt = now()
      stamp = s
    } catch (e) { log(`Apps: não deu para ler os .desktop (${e})`) }
    return true
  }

  /** @param {string} id */
  function get(id) { return byId.get(id) || null }

  /** Data URL do ícone de um app (ou null) @param {string} id */
  function iconOf(id) {
    const a = byId.get(id)
    const file = a ? resolveIcon(a.icon, dirs, exists) : null
    return file ? iconDataUrl(file) : null
  }

  /** Programa no PATH @param {string} name */
  function which(name) {
    for (const d of String(pathVar || '').split(path.delimiter).filter(Boolean)) {
      const p = path.join(d, name)
      if (exists(p)) return p
    }
    return null
  }

  /** Abre o app (só ids da lista) @param {string} id */
  function launch(id) {
    const a = byId.get(id)
    if (!a) { log(`Apps: '${id}' fora da lista de .desktop`); return false }
    const gtk = which('gtk-launch')
    /** @type {[string, string[]] | null} */
    let cmd = gtk ? [gtk, [a.id]] : null
    if (!cmd) {
      const args = execArgs(a.exec)
      if (!args.length) { log(`Apps: Exec vazio em ${a.file}`); return false }
      cmd = [args[0], args.slice(1)]
    }
    try {
      const child = spawnImpl(cmd[0], cmd[1], { stdio: 'ignore', detached: true })
      child.on('error', (e) => log(`Apps: não abriu ${a.name} (${e.message})`))
      child.unref()
      return true
    } catch (e) { log(`Apps: não abriu ${a.name} (${e})`); return false }
  }

  return {
    refresh, get, iconOf, launch,
    /** @param {{ cls: string, instance: string }} w */
    appFor: (w) => appForWindow(idx, w),
    get list() { return apps },
    dirs,
  }
}

module.exports = { parseDesktopEntry, localized, toApp, dataDirs, scanApps, resolveIcon, iconDataUrl, appClassNames, classIndex, appForWindow, execArgs, createApps }
