// @ts-check
'use strict'
// Parte do `notch.sh --diagnostico` que olha o desktop: distro, sessão, gerenciador de janelas, telas, outros docks, painéis e a janela do notch.
// SÓ LEITURA, no máximo TIMEOUT_MS no total: o que não chegou a tempo sai como "não sei".
// Privacidade: não imprime título nem classe de janela (outros docks só de uma lista fixa), nome de monitor, rede ou caminho.
// Quem usa: diagnostico.js. O bloco "Desktop" tem os mesmos rótulos do `instalar-linux.sh --diagnostico`: mudou aqui, mude lá (contrato: CONTRATOS.md §8.10).

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { XConnection, decodeStringList, parseWmHints } = require('./wm/x11')
const { detectWm, sessionKind, isXwayland, supportedHints, HINTS } = require('./wm/detect')

const TIMEOUT_MS = 3000
const UNKNOWN = 'não sei'
const MAX_WINDOWS = 3000
const TREE_DEPTH = 3
const ALL_DESKTOPS = 0xffffffff
const NOTCH_CLASS = 'notch-linux'
const APPARMOR_FILE = '/proc/sys/kernel/apparmor_restrict_unprivileged_userns'

/** Outros docks: classe da janela (minúscula) -> nome impresso */
const DOCKS = new Map([['plank', 'plank'], ['cairo-dock', 'cairo-dock'], ['docky', 'docky'], ['latte-dock', 'latte-dock'], ['lattedock', 'latte-dock']])
/** Compositores conhecidos: só estes nomes são impressos (o nome vem de uma janela) */
const COMPOSITORS = ['picom', 'compton', 'xcompmgr', 'compiz', 'xfwm4', 'muffin', 'gala', 'gnome shell', 'mutter', 'kwin', 'marco']
/** Desktops que desenham o painel dentro do próprio shell, sem janela de painel */
const SHELL_PANELS = ['cinnamon', 'gnome', 'gala']

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 * @typedef {{ dock: boolean, type: string, rect: Rect | null, above: boolean, allDesktops: boolean | null, noFocus: boolean, reserve: number, visible: boolean }} NotchWindow
 * @typedef {object} Facts tudo que foi lido; undefined = não chegou a tempo ou não deu para ler
 * @property {string} [distro]
 * @property {string} kernel
 * @property {string} arch
 * @property {string} [glibc]
 * @property {import('./wm/detect').SessionKind} session
 * @property {string} desktop
 * @property {boolean} waylandHint há sinal de Wayland no ambiente (a sessão ou WAYLAND_DISPLAY)
 * @property {string[]} [xsessions]
 * @property {string[]} [waylandSessions]
 * @property {boolean} [sandbox] o AppArmor restringe os user namespaces
 * @property {string} [xError] por que não há dados do X
 * @property {boolean} [xwayland]
 * @property {{ kind: import('./wm/detect').WmKind, name: string | null }} [wm]
 * @property {{ on: boolean, name: string | null }} [compositor]
 * @property {Set<string> | null} [hints]
 * @property {Rect[]} [monitors]
 * @property {number} [scale]
 * @property {{ width: number, height: number }} [root]
 * @property {Rect | null} [workArea] null = o WM não publica
 * @property {string[]} [docks]
 * @property {{ top: number, bottom: number }} [struts] espaço das janelas de painel (as nossas não contam)
 * @property {NotchWindow[]} [notch]
 * @property {boolean} [timedOut]
 */

/** Texto de fora numa linha só e curto @param {unknown} v @param {number} [max] */
const clean = (v, max = 80) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max)
/** @param {boolean | null | undefined} v */
const yesNo = (v) => (v === true ? 'sim' : v === false ? 'não' : UNKNOWN)
/** @param {Rect} r */
const rectText = (r) => `${r.width}x${r.height}${r.x < 0 ? '' : '+'}${r.x}${r.y < 0 ? '' : '+'}${r.y}`

/** PRETTY_NAME do os-release @param {string} text */
function prettyName(text) {
  const m = /^PRETTY_NAME=(.*)$/m.exec(text)
  return m ? clean(m[1].trim().replace(/^(["'])(.*)\1$/, '$2')) : ''
}

/** Escala pelo Xft.dpi do RESOURCE_MANAGER (96 = 1) @param {string | null} resources */
function scaleFromResources(resources) {
  const m = /^Xft\.dpi:\s*(\d+(?:\.\d+)?)\s*$/m.exec(resources || '')
  const dpi = m ? Number(m[1]) : 0
  return dpi > 0 ? Math.round((dpi / 96) * 100) / 100 : undefined
}

/** @param {string} dir */
async function sessionNames(dir) {
  try { return (await fs.promises.readdir(dir)).filter((n) => n.endsWith('.desktop')).map((n) => clean(n.slice(0, -8), 40)).sort() } catch { return [] }
}

/**
 * Janelas com classe, em toda a árvore até TREE_DEPTH: outros docks e o notch nem sempre entram em _NET_CLIENT_LIST.
 * @param {XConnection} conn @returns {Promise<{ id: number, classes: string[] }[]>}
 */
async function classedWindows(conn) {
  /** @type {number[]} */
  const all = []
  let level = [conn.root]
  for (let depth = 0; depth < TREE_DEPTH && level.length && all.length < MAX_WINDOWS; depth++) {
    level = (await Promise.all(level.map((id) => conn.children(id)))).flat().slice(0, MAX_WINDOWS - all.length)
    all.push(...level)
  }
  const read = await Promise.all(all.map(async (id) => {
    const p = await conn.getProperty(id, 'WM_CLASS')
    return { id, classes: p ? decodeStringList(p.data).map((c) => c.toLowerCase()) : [] }
  }))
  return read.filter((w) => w.classes.length)
}

/** Strut da janela: [left, right, top, bottom, ...] @param {XConnection} conn @param {number} id */
async function strutOf(conn, id) {
  const partial = await conn.getCardinals(id, '_NET_WM_STRUT_PARTIAL')
  return partial.length ? partial : conn.getCardinals(id, '_NET_WM_STRUT')
}

/** @param {XConnection} conn @param {number} id @returns {Promise<NotchWindow | null>} null = janela auxiliar do Electron, sem tipo */
async function readNotchWindow(conn, id) {
  const [types, states, desktop, hints, strut, rect, visible, title, aType, aNotification, aAbove, aSticky] = await Promise.all([
    conn.getCardinals(id, '_NET_WM_WINDOW_TYPE'), conn.getCardinals(id, '_NET_WM_STATE'), conn.getCardinals(id, '_NET_WM_DESKTOP'),
    conn.getProperty(id, 'WM_HINTS'), strutOf(conn, id), conn.geometry(id), conn.isViewable(id), conn.getText(id, '_NET_WM_NAME'),
    conn.atom('_NET_WM_WINDOW_TYPE_DOCK'), conn.atom('_NET_WM_WINDOW_TYPE_NOTIFICATION'), conn.atom('_NET_WM_STATE_ABOVE'), conn.atom('_NET_WM_STATE_STICKY'),
  ])
  if (!types.length) return null
  const type = types.includes(aType) ? 'dock' : types.includes(aNotification) ? 'notification' : 'outro'
  const everywhere = desktop[0] === ALL_DESKTOPS || states.includes(aSticky)
  return {
    dock: title === 'Notch 2.0 Dock', // o título só é comparado, nunca impresso
    type,
    rect,
    above: type !== 'outro' || states.includes(aAbove), // os dois tipos ficam por cima das janelas comuns
    allDesktops: everywhere ? true : desktop.length ? false : null,
    noFocus: hints ? parseWmHints(hints.data).input === false : false,
    reserve: strut[3] || 0,
    visible: visible === true,
  }
}

/** Janelas: outros docks, painéis e as do notch @param {XConnection} conn @param {Facts} f */
async function readWindows(conn, f) {
  const dockType = await conn.atom('_NET_WM_WINDOW_TYPE_DOCK')
  const list = await classedWindows(conn)
  const own = list.filter((w) => w.classes.includes(NOTCH_CLASS))
  const others = list.filter((w) => !w.classes.includes(NOTCH_CLASS))
  /** @type {Set<string>} */
  const docks = new Set()
  const struts = { top: 0, bottom: 0 }
  const [notch] = await Promise.all([
    Promise.all(own.map((w) => readNotchWindow(conn, w.id))),
    ...others.map(async (w) => {
      const known = w.classes.map((c) => DOCKS.get(c)).find(Boolean)
      const isDock = (await conn.getCardinals(w.id, '_NET_WM_WINDOW_TYPE')).includes(dockType)
      if ((!known && !isDock) || !await conn.isViewable(w.id)) return
      if (known) docks.add(known)
      if (!isDock) return
      const strut = await strutOf(conn, w.id)
      struts.top = Math.max(struts.top, strut[2] || 0)
      struts.bottom = Math.max(struts.bottom, strut[3] || 0)
    }),
  ])
  f.docks = [...docks].sort()
  f.struts = struts
  f.notch = notch.filter((w) => w !== null)
}

/** Tudo que vem do servidor X; cada leitura preenche o seu campo @param {XConnection} conn @param {Facts} f */
async function readX(conn, f) {
  await Promise.all([
    (async () => { f.xwayland = await isXwayland(conn) })(),
    (async () => { f.wm = await detectWm(conn, { timeoutMs: 0 }) })(),
    (async () => {
      const owner = await conn.selectionOwner('_NET_WM_CM_S0')
      const name = owner ? String((await conn.getText(owner, '_NET_WM_NAME')) || (await conn.getText(owner, 'WM_NAME')) || '').toLowerCase() : ''
      f.compositor = { on: owner !== 0, name: COMPOSITORS.find((c) => name.includes(c)) || null }
    })(),
    (async () => { f.hints = await supportedHints(conn) })(),
    (async () => { f.monitors = await conn.monitors() })(),
    (async () => { f.scale = scaleFromResources(await conn.getText(conn.root, 'RESOURCE_MANAGER')) })(),
    (async () => { const g = await conn.geometry(conn.root); if (g) f.root = { width: g.width, height: g.height } })(),
    (async () => {
      const [x, y, width, height] = await conn.getCardinals(conn.root, '_NET_WORKAREA')
      f.workArea = width && height ? { x, y, width, height } : null
    })(),
    readWindows(conn, f),
  ])
}

/**
 * Espaço dos painéis no topo e na base (null = não dá para saber). As janelas de painel dizem o seu; Cinnamon e GNOME não têm essa janela:
 * com um monitor só, vale também a área útil. A nossa reserva entra na área útil (o WM usa a maior das duas), então pode esconder um painel menor.
 * @param {Facts} f @returns {{ top: number | null, bottom: number | null }}
 */
function panels(f) {
  if (!f.struts) return { top: null, bottom: null }
  const { top, bottom } = f.struts
  const hidden = Boolean(f.wm && SHELL_PANELS.includes(f.wm.kind))
  if (!f.workArea || !f.root || !f.monitors || f.monitors.length !== 1) return hidden ? { top: top || null, bottom: bottom || null } : { top, bottom }
  const own = Math.max(0, ...(f.notch || []).map((w) => w.reserve))
  const gapBottom = f.root.height - (f.workArea.y + f.workArea.height)
  const areaBottom = gapBottom > own ? gapBottom : 0
  const covered = hidden && own > 0 && !areaBottom && !bottom
  return { top: Math.max(top, f.workArea.y), bottom: covered ? null : Math.max(bottom, areaBottom) }
}

/** Dicas EWMH que o WM não anuncia (null = não dá para saber) @param {Facts} f */
const missingHints = (f) => (f.hints ? HINTS.filter((h) => !(/** @type {Set<string>} */ (f.hints)).has(h)) : null)

/** Uma linha por problema achado @param {Facts} f @returns {string[]} */
function problems(f) {
  const out = []
  if (f.session === 'wayland') out.push('a sessão é Wayland e o notch só funciona em X11: escolha uma sessão X11 na tela de login')
  else if (f.xwayland) out.push('o servidor X é o XWayland (a sessão de verdade é Wayland): o notch só funciona direito em X11')
  if (f.arch !== 'x86_64') out.push(`só há pacote para x86_64 (esta máquina é ${f.arch})`)
  if (f.timedOut) out.push(`a leitura passou de ${TIMEOUT_MS / 1000} s: o que faltou aparece como "${UNKNOWN}"`)
  if (f.xError) out.push(`não consegui ler o servidor X (${f.xError})`)
  if (f.wm && !f.wm.name) out.push('nenhum gerenciador de janelas se anunciou')
  if (f.compositor && !f.compositor.on) out.push('sem compositor: o notch fica opaco, sem transparência')
  for (const d of f.docks || []) out.push(`o ${d} também está aberto: com o Dock do notch ligado ficam dois docks`)
  const missing = missingHints(f) || []
  if (missing.includes('_NET_CLIENT_LIST') || missing.includes('_NET_ACTIVE_WINDOW')) out.push('o gerenciador de janelas não informa as janelas abertas: o dock não mostra nem troca de app')
  if (missing.includes('_NET_WM_STRUT_PARTIAL')) out.push('o gerenciador de janelas não reserva espaço: a janela maximizada pode ficar embaixo do dock')
  if (f.notch && !f.notch.length) {
    out.push('a janela do notch não foi encontrada: ele não está aberto')
    if (f.sandbox) out.push('o AppArmor deste sistema bloqueia programas como o notch até haver um perfil para ele: se ele não abre, pode ser isso')
  }
  for (const w of f.notch || []) {
    const which = w.dock ? 'a janela do dock' : 'a janela do notch'
    if (!w.visible) { out.push(`${which} está escondida (normal só com um app em tela cheia)`); continue }
    if (!w.above) out.push(`${which} não está por cima das outras`)
    if (w.allDesktops === false) out.push(`${which} só aparece em uma área de trabalho`)
    if (!w.noFocus) out.push(`${which} pode roubar o foco ao clicar`)
  }
  return out
}

/** @param {NotchWindow} w @param {Facts} f */
function notchLine(w, f) {
  const reserve = f.wm && f.wm.kind === 'i3' ? `reserva ${w.reserve} px (no i3 ela é feita pelo gaps)` : `reserva ${w.reserve} px`
  return `  ${w.dock ? 'dock' : 'notch'}: ${w.type}, ${w.rect ? rectText(w.rect) : `posição ${UNKNOWN}`}, por cima ${yesNo(w.above)}, todas as áreas ${yesNo(w.allDesktops)}, foco desligado ${yesNo(w.noFocus)}, ${reserve}`
}

/** Texto final (rótulos fixos) @param {Facts} f */
function render(f) {
  const names = (/** @type {string[] | undefined} */ list) => (list ? list.join(', ') || 'nenhuma' : UNKNOWN)
  const px = (/** @type {number | null} */ v) => (v === null ? UNKNOWN : `${v} px`)
  const p = panels(f)
  const missing = missingHints(f)
  const compositor = f.compositor ? (f.compositor.on ? `sim (${f.compositor.name || UNKNOWN})` : 'não') : UNKNOWN
  // XWayland antigo não se identifica: sem a extensão e com sinal de Wayland, a resposta não é "não"
  const xwayland = f.waylandHint && !f.xwayland ? UNKNOWN : yesNo(f.xwayland)
  const found = problems(f)
  return [
    'Desktop',
    `  distro: ${f.distro || UNKNOWN}; kernel ${f.kernel}; ${f.arch}; ${f.glibc || `glibc ${UNKNOWN}`}`,
    `  sessão: ${f.session === 'unknown' ? UNKNOWN : f.session}; XWayland: ${xwayland}; desktop: ${f.desktop || UNKNOWN}`,
    `  sessões instaladas: X11: ${names(f.xsessions)}; Wayland: ${names(f.waylandSessions)}`,
    `  WM: ${f.wm ? `${clean(f.wm.name, 40) || 'nenhum'} (${f.wm.kind})` : UNKNOWN}; compositor: ${compositor}`,
    `  telas: ${f.monitors && f.monitors.length ? f.monitors.map(rectText).join(', ') : UNKNOWN}; escala ${f.scale ?? UNKNOWN}; área útil ${f.workArea ? rectText(f.workArea) : UNKNOWN}`,
    `  outros docks: ${f.docks ? f.docks.join(', ') || 'nenhum' : UNKNOWN}; painéis: topo ${px(p.top)}, base ${px(p.bottom)}`,
    `  o WM não anuncia: ${missing ? missing.join(', ') || 'nada (tem tudo que o notch usa)' : UNKNOWN}`,
    `  sandbox: restrição do AppArmor ${yesNo(f.sandbox)}`,
    'Janela do notch',
    ...(f.notch ? (f.notch.length ? f.notch.map((w) => notchLine(w, f)) : ['  notch: não está aberto']) : [`  notch: ${UNKNOWN}`]),
    'Problemas achados',
    ...(found.length ? found.map((t) => `  - ${t}`) : ['  nenhum']),
  ].join('\n')
}

/** Motivo curto de uma falha do X, sem endereço nem caminho @param {unknown} e */
function xErrorText(e) {
  const code = e && /** @type {any} */ (e).code
  if (code === 'MODULE_NOT_FOUND') return 'falta o pacote x11 do npm'
  return typeof code === 'string' && /^E[A-Z]+$/.test(code) ? code : 'erro na conexão'
}

/**
 * Lê tudo e devolve o texto. Nunca lança.
 * @param {{ env?: NodeJS.ProcessEnv, root?: string, open?: (display: string) => Promise<XConnection>, timeoutMs?: number,
 *           glibc?: () => Promise<string>, kernel?: string, arch?: string }} [opts] só os testes trocam (root: pasta no lugar de "/")
 */
async function desktopReport(opts = {}) {
  const env = opts.env || process.env
  const at = (/** @type {string} */ file) => path.join(opts.root || '/', file)
  const open = opts.open || ((/** @type {string} */ display) => XConnection.open(display))
  const arch = opts.arch || process.arch
  /** @type {Facts} */
  const f = {
    kernel: clean(opts.kernel || os.release(), 60),
    arch: arch === 'x64' ? 'x86_64' : arch === 'arm64' ? 'aarch64' : arch,
    session: sessionKind(env),
    desktop: clean(env.XDG_CURRENT_DESKTOP, 60),
    waylandHint: sessionKind(env) === 'wayland' || Boolean(env.WAYLAND_DISPLAY),
  }
  const glibc = opts.glibc || (() => new Promise((resolve) => execFile('getconf', ['GNU_LIBC_VERSION'], { timeout: 1500 }, (err, out) => resolve(err ? '' : String(out)))))
  /** @type {XConnection | null} */
  let conn = null
  let over = false

  const jobs = [
    (async () => {
      for (const file of ['etc/os-release', 'usr/lib/os-release']) {
        try { f.distro = prettyName(await fs.promises.readFile(at(file), 'utf8')); return } catch {}
      }
    })(),
    (async () => { f.glibc = clean(await glibc(), 40) })(),
    (async () => { f.xsessions = await sessionNames(at('usr/share/xsessions')) })(),
    (async () => { f.waylandSessions = await sessionNames(at('usr/share/wayland-sessions')) })(),
    (async () => {
      try { f.sandbox = (await fs.promises.readFile(at(APPARMOR_FILE), 'utf8')).trim() === '1' } catch (e) { if (/** @type {any} */ (e).code === 'ENOENT') f.sandbox = false }
    })(),
    (async () => {
      if (!env.DISPLAY) { f.xError = 'sem DISPLAY'; return }
      try {
        const c = await open(env.DISPLAY)
        if (over) { c.close(); return } // conectou depois do prazo
        conn = c
        await readX(c, f)
      } catch (e) { if (!over) f.xError = xErrorText(e) }
    })(),
  ]
  /** @type {NodeJS.Timeout | undefined} */
  let timer
  const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve('timeout'), opts.timeoutMs ?? TIMEOUT_MS) })
  if (await Promise.race([Promise.allSettled(jobs), timeout]) === 'timeout') f.timedOut = true
  clearTimeout(timer)
  over = true
  const text = render(f)
  if (conn) /** @type {XConnection} */ (conn).close()
  return text
}

module.exports = { desktopReport, render, problems, panels, prettyName, scaleFromResources, TIMEOUT_MS }
