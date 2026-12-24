// @ts-check
'use strict'
// Descobre qual gerenciador de janelas está rodando (EWMH: _NET_SUPPORTING_WM_CHECK → _NET_WM_NAME), se há compositor,
// se a sessão é X11 ou Wayland e quais dicas EWMH o WM anuncia (_NET_SUPPORTED).

/** @typedef {'i3' | 'cinnamon' | 'xfce' | 'kde' | 'gnome' | 'mate' | 'openbox' | 'gala' | 'other'} WmKind */
/** @typedef {'x11' | 'wayland' | 'unknown'} SessionKind */

/**
 * Trecho do nome (minúsculo) -> tipo, na ordem. Os derivados do Mutter vêm antes dele: o Muffin se anuncia como "Mutter (Muffin)".
 * @type {[string, WmKind][]}
 */
const WM_NAMES = [
  ['muffin', 'cinnamon'],
  ['cinnamon', 'cinnamon'],
  ['gala', 'gala'],
  ['gnome shell', 'gnome'],
  ['mutter', 'gnome'],
  ['xfwm4', 'xfce'],
  ['kwin', 'kde'],
  ['marco', 'mate'],
  ['openbox', 'openbox'],
]

/** Dicas EWMH que o notch usa: só estas são procuradas em _NET_SUPPORTED */
const HINTS = [
  '_NET_CLIENT_LIST', '_NET_CLIENT_LIST_STACKING', '_NET_ACTIVE_WINDOW', '_NET_CLOSE_WINDOW', '_NET_WORKAREA', '_NET_WM_DESKTOP',
  '_NET_WM_STATE_ABOVE', '_NET_WM_STATE_FULLSCREEN', '_NET_WM_STRUT_PARTIAL', '_NET_WM_WINDOW_TYPE_DOCK',
]

/** @param {string | null} name @returns {WmKind} */
function classifyWm(name) {
  const n = String(name || '').toLowerCase()
  if (n === 'i3' || n.startsWith('i3 ')) return 'i3'
  const hit = WM_NAMES.find(([part]) => n.includes(part))
  return hit ? hit[1] : 'other'
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Tenta por até `timeoutMs` (no autostart o WM pode demorar a subir). Sem WM: { kind: 'other', name: null }.
 * @param {import('./x11').XConnection} conn
 * @param {{ timeoutMs?: number, stepMs?: number }} [options]
 * @returns {Promise<{ kind: WmKind, name: string | null }>}
 */
async function detectWm(conn, { timeoutMs = 10000, stepMs = 500 } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const [wmWindow] = await conn.getCardinals(conn.root, '_NET_SUPPORTING_WM_CHECK')
    if (wmWindow) {
      const name = await conn.getText(wmWindow, '_NET_WM_NAME')
      if (name) return { kind: classifyWm(name), name }
    }
    if (Date.now() >= deadline) return { kind: 'other', name: null }
    await sleep(stepMs)
  }
}

/** Há compositor? (dono de _NET_WM_CM_S0; só com ele a janela pode ser transparente) @param {import('./x11').XConnection} conn */
async function hasCompositor(conn) {
  return (await conn.selectionOwner('_NET_WM_CM_S0')) !== 0
}

/** Desktops que sempre sobem com compositor: no início automático ele pode aparecer um pouco depois do WM (no KDE dá para desligar) */
const COMPOSITED = ['cinnamon', 'gnome', 'gala', 'kde']

/**
 * hasCompositor, esperando até `timeoutMs` nos desktops de COMPOSITED: a janela nasce opaca ou transparente e não muda depois.
 * @param {import('./x11').XConnection} conn @param {WmKind} kind @param {{ timeoutMs?: number, stepMs?: number }} [options]
 */
async function waitCompositor(conn, kind, { timeoutMs = 3000, stepMs = 200 } = {}) {
  const deadline = Date.now() + (COMPOSITED.includes(kind) ? timeoutMs : 0)
  for (;;) {
    if (await hasCompositor(conn)) return true
    if (Date.now() >= deadline) return false
    await sleep(stepMs)
  }
}

/** Tipo da sessão pelo ambiente. 'unknown' = sem XDG_SESSION_TYPE ou com outro valor (ex.: "tty" de quem abre o X pelo startx) @param {NodeJS.ProcessEnv} [env] @returns {SessionKind} */
function sessionKind(env = process.env) {
  const t = String(env.XDG_SESSION_TYPE || '').toLowerCase()
  return t === 'x11' || t === 'wayland' ? t : 'unknown'
}

/** O servidor X é o XWayland? (extensão XWAYLAND; o XWayland anterior ao 23.1 não a tem) @param {import('./x11').XConnection} conn */
async function isXwayland(conn) {
  return conn.hasExtension('XWAYLAND')
}

/** Dicas de HINTS que o WM anuncia em _NET_SUPPORTED. null = o WM não publica a lista @param {import('./x11').XConnection} conn @returns {Promise<Set<string> | null>} */
async function supportedHints(conn) {
  const listed = new Set(await conn.getCardinals(conn.root, '_NET_SUPPORTED'))
  if (!listed.size) return null
  const atoms = await Promise.all(HINTS.map((name) => conn.atom(name)))
  return new Set(HINTS.filter((_name, i) => listed.has(atoms[i])))
}

module.exports = { classifyWm, detectWm, hasCompositor, waitCompositor, sessionKind, isXwayland, supportedHints, HINTS }
