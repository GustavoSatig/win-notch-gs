// @ts-check
'use strict'
// Janelas abertas pelo X11/EWMH, para o dock e a aba Apps.
//   Lista: _NET_CLIENT_LIST_STACKING (de baixo para cima; invertida = a mais recente primeiro), senão _NET_CLIENT_LIST.
//   Por janela: título (_NET_WM_NAME/WM_NAME), WM_CLASS (instância e classe), _NET_WM_PID, tipo, estado (_NET_WM_STATE),
//   pedido de atenção (WM_HINTS urgência ou _NET_WM_STATE_DEMANDS_ATTENTION) e se é diálogo de outra (WM_TRANSIENT_FOR).
//   Fica fora: a janela do notch, docks/painéis/desktop/menus/avisos, quem pede para sair da barra (SKIP_TASKBAR) e diálogos filhos.
//   Ícone: _NET_WM_ICON (ARGB não pré-multiplicado, 32 bits por pixel) -> BGRA pré-multiplicado, o que o
//   nativeImage.createFromBitmap do Electron espera (Skia N32 em little-endian).
// Eventos: _NET_CLIENT_LIST e _NET_ACTIVE_WINDOW no root; título, estado, dicas e ícone em cada janela listada (só com alguém observando).

const { decodeStringList } = require('./wm/x11')

const URGENCY_HINT = 256 // bit 8 do WM_HINTS.flags
const ICON_WANT = 64 // tamanho preferido do ícone (px)
const SKIP_TYPES = ['DOCK', 'DESKTOP', 'TOOLBAR', 'MENU', 'SPLASH', 'NOTIFICATION', 'DROPDOWN_MENU', 'POPUP_MENU', 'TOOLTIP', 'COMBO', 'DND', 'UTILITY']
const STATE_NAMES = ['HIDDEN', 'SKIP_TASKBAR', 'FULLSCREEN', 'DEMANDS_ATTENTION']
const WATCHED_PROPS = ['_NET_WM_NAME', 'WM_NAME', '_NET_WM_STATE', 'WM_HINTS', '_NET_WM_ICON']

/**
 * @typedef {{ id: number, title: string, instance: string, cls: string, pid: number | null, minimized: boolean, attention: boolean }} XWindow
 */

/** WM_CLASS = "instância\0classe\0" @param {Buffer | null} data */
function parseWmClass(data) {
  if (!data) return { instance: '', cls: '' }
  const [instance = '', cls = ''] = decodeStringList(data)
  return { instance, cls }
}

/**
 * Ícones dentro do _NET_WM_ICON: largura, altura e o começo dos pixels. Entrada malformada é cortada onde quebra.
 * @param {number[]} values vetor de 32 bits
 * @returns {{ width: number, height: number, start: number }[]}
 */
function parseIcons(values) {
  const out = []
  let i = 0
  while (i + 2 <= values.length) {
    const width = values[i] >>> 0
    const height = values[i + 1] >>> 0
    const n = width * height
    if (!width || !height || width > 1024 || height > 1024 || i + 2 + n > values.length) break
    out.push({ width, height, start: i + 2 })
    i += 2 + n
  }
  return out
}

/** O menor ícone com pelo menos `want` px; sem nenhum, o maior @param {{ width: number, height: number, start: number }[]} icons @param {number} [want] */
function pickIcon(icons, want = ICON_WANT) {
  if (!icons.length) return null
  const big = icons.filter((c) => Math.min(c.width, c.height) >= want).sort((a, b) => a.width * a.height - b.width * b.height)
  if (big.length) return big[0]
  return [...icons].sort((a, b) => b.width * b.height - a.width * a.height)[0]
}

/**
 * Pixels ARGB (0xAARRGGBB, não pré-multiplicado) -> bytes B, G, R, A pré-multiplicados.
 * @param {number[]} values @param {number} start @param {number} width @param {number} height
 */
function argbToBgra(values, start, width, height) {
  const n = width * height
  const out = Buffer.alloc(n * 4)
  for (let i = 0; i < n; i++) {
    const v = values[start + i] >>> 0
    const a = (v >>> 24) & 0xff
    const r = (v >>> 16) & 0xff
    const g = (v >>> 8) & 0xff
    const b = v & 0xff
    const o = i * 4
    out[o] = Math.round((b * a) / 255)
    out[o + 1] = Math.round((g * a) / 255)
    out[o + 2] = Math.round((r * a) / 255)
    out[o + 3] = a
  }
  return out
}

/**
 * A janela entra no dock/Apps? (tipos e estados já em nomes curtos: 'NORMAL', 'HIDDEN'...)
 * @param {{ id: number, types: string[], states: string[], transientFor: number }} w @param {number | number[]} own as janelas do notch (em Os dois são duas)
 */
function isListed(w, own) {
  if (Array.isArray(own) ? own.includes(w.id) : w.id === own) return false
  if (w.types.some((t) => SKIP_TYPES.includes(t))) return false
  if (w.states.includes('SKIP_TASKBAR')) return false
  if (w.transientFor && w.types.includes('DIALOG')) return false
  return true
}

/**
 * Lê e observa as janelas pelo X.
 * @param {{ conn: import('./wm/x11').XConnection, ownId: () => number | number[], wm: import('./wm/detect').WmKind, log: (m: string) => void,
 *           onChange?: () => void, debounceMs?: number }} deps
 *   onChange: algo nas janelas mudou (já com o atraso que junta rajadas)
 */
function createWindows({ conn, ownId, wm, log, onChange = () => {}, debounceMs = 250 }) {
  /** átomo -> nome curto (tipos e estados) @type {Map<number, string>} */
  const shortNames = new Map()
  /** dados que quase não mudam, por janela @type {Map<number, { instance: string, cls: string, pid: number | null, types: string[], transientFor: number }>} */
  const fixed = new Map()
  /** @type {Map<number, () => void>} */ const watches = new Map()
  /** @type {(() => void) | null} */ let stopRoot = null
  /** @type {NodeJS.Timeout | null} */ let debounce = null
  /** @type {Set<number>} */ let watchedAtoms = new Set()
  let ready = false

  async function prepare() {
    if (ready) return
    for (const t of ['NORMAL', 'DIALOG', ...SKIP_TYPES]) shortNames.set(await conn.atom(`_NET_WM_WINDOW_TYPE_${t}`), t)
    for (const s of STATE_NAMES) shortNames.set(await conn.atom(`_NET_WM_STATE_${s}`), s)
    watchedAtoms = new Set(await Promise.all(WATCHED_PROPS.map((p) => conn.atom(p))))
    ready = true
  }

  /** @param {number[]} atoms */
  const names = (atoms) => atoms.map((a) => shortNames.get(a)).filter((n) => typeof n === 'string')

  /** @param {number} id */
  async function readFixed(id) {
    const known = fixed.get(id)
    if (known) return known
    const [klass, pid, types, transient] = await Promise.all([
      conn.getProperty(id, 'WM_CLASS'),
      conn.getCardinals(id, '_NET_WM_PID'),
      conn.getCardinals(id, '_NET_WM_WINDOW_TYPE'),
      conn.getCardinals(id, 'WM_TRANSIENT_FOR'),
    ])
    const v = { ...parseWmClass(klass ? klass.data : null), pid: pid[0] || null, types: names(types), transientFor: transient[0] || 0 }
    fixed.set(id, v)
    return v
  }

  /** Janelas listadas, a mais recente primeiro @returns {Promise<XWindow[]>} */
  async function list() {
    await prepare()
    let ids = await conn.getCardinals(conn.root, '_NET_CLIENT_LIST_STACKING')
    if (!ids.length) ids = await conn.getCardinals(conn.root, '_NET_CLIENT_LIST')
    ids = [...ids].reverse()
    const alive = new Set(ids)
    for (const id of [...fixed.keys()]) if (!alive.has(id)) fixed.delete(id)
    const own = ownId()
    const rows = await Promise.all(ids.map(async (id) => {
      try {
        const f = await readFixed(id)
        const [netName, states, hints] = await Promise.all([conn.getText(id, '_NET_WM_NAME'), conn.getCardinals(id, '_NET_WM_STATE'), conn.getCardinals(id, 'WM_HINTS')])
        const title = netName ?? (await conn.getText(id, 'WM_NAME')) ?? ''
        const st = names(states)
        if (!isListed({ id, types: f.types, states: st, transientFor: f.transientFor }, own)) return null
        return /** @type {XWindow} */ ({
          id, title, instance: f.instance, cls: f.cls, pid: f.pid,
          // o i3 não minimiza (HIDDEN lá é janela de aba escondida ou de outra área de trabalho)
          minimized: wm !== 'i3' && st.includes('HIDDEN'),
          attention: st.includes('DEMANDS_ATTENTION') || Boolean((hints[0] || 0) & URGENCY_HINT),
        })
      } catch { return null }
    }))
    if (stopRoot) syncWatches(ids)
    return rows.filter((r) => r !== null)
  }

  /** Janela ativa (0 = nenhuma) */
  async function active() {
    const [id] = await conn.getCardinals(conn.root, '_NET_ACTIVE_WINDOW')
    return id || 0
  }

  /**
   * Ícone da janela em BGRA pré-multiplicado (ou null)
   * @param {number} id @returns {Promise<{ width: number, height: number, bgra: Buffer } | null>}
   */
  async function icon(id) {
    const values = await conn.getCardinals(id, '_NET_WM_ICON')
    const pick = pickIcon(parseIcons(values))
    if (!pick) return null
    return { width: pick.width, height: pick.height, bgra: argbToBgra(values, pick.start, pick.width, pick.height) }
  }

  function changed() {
    if (debounce) clearTimeout(debounce)
    debounce = setTimeout(() => { debounce = null; onChange() }, debounceMs)
  }

  /** Observa as janelas da lista e larga as que sumiram @param {number[]} ids */
  function syncWatches(ids) {
    const want = new Set(ids)
    for (const [id, stop] of watches) if (!want.has(id)) { stop(); watches.delete(id) }
    for (const id of ids) {
      if (watches.has(id)) continue
      try { watches.set(id, conn.watchWindow(id, (ev) => { if (watchedAtoms.has(ev.atom)) changed() })) } catch {}
    }
  }

  async function start() {
    if (stopRoot) return
    await prepare()
    const listAtom = await conn.atom('_NET_CLIENT_LIST')
    const stackAtom = await conn.atom('_NET_CLIENT_LIST_STACKING')
    const activeAtom = await conn.atom('_NET_ACTIVE_WINDOW')
    stopRoot = conn.watchRoot((ev) => { if (ev.atom === listAtom || ev.atom === stackAtom || ev.atom === activeAtom) changed() })
  }

  function stop() {
    if (stopRoot) { stopRoot(); stopRoot = null }
    for (const s of watches.values()) s()
    watches.clear()
    if (debounce) { clearTimeout(debounce); debounce = null }
  }

  /** Ativa (fonte 2: o WM obedece, mesmo em outra área de trabalho) @param {number} id */
  async function focus(id) {
    await conn.sendToRoot(id, '_NET_ACTIVE_WINDOW', [2, 0, 0])
  }

  /** Minimiza (ICCCM WM_CHANGE_STATE com IconicState = 3); o i3 não minimiza @param {number} id */
  async function minimize(id) {
    if (wm === 'i3') return false
    await conn.sendToRoot(id, 'WM_CHANGE_STATE', [3])
    return true
  }

  /** Pede para fechar (_NET_CLOSE_WINDOW, fonte 2: o app pode perguntar se salva) @param {number} id */
  async function close(id) {
    await conn.sendToRoot(id, '_NET_CLOSE_WINDOW', [0, 2])
  }

  return { list, active, icon, start, stop, focus, minimize, close, get watching() { return Boolean(stopRoot) } }
}

module.exports = { URGENCY_HINT, SKIP_TYPES, parseWmClass, parseIcons, pickIcon, argbToBgra, isListed, createWindows }
