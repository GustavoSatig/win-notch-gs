// @ts-check
'use strict'
// Painéis e docks de outros programas na tela do notch (só fora do i3): quanto ocupam no topo e na base, em pixels do X.
//   - Painel com janela própria (Xfce, MATE, KDE, Plank...): janela do tipo DOCK com _NET_WM_STRUT_PARTIAL (senão _NET_WM_STRUT).
//   - Cinnamon, GNOME e Gala desenham o painel no próprio shell, sem janela: vale também a área útil que o WM publica. A nossa reserva
//     entra nessa área, então a base só é aprendida quando a medida não é a da nossa reserva (createPanelWatch).
// Tudo por evento do X. Quem usa: main.js (lugar e reserva), reserve.js (conferir a reserva) e diag-desktop.js (nomes e strut).
// desktopMessage monta o aviso dos Ajustes › Modo (outro dock aberto, limites do gerenciador de janelas).

const { decodeStringList } = require('./wm/x11')

/** Outros docks: classe da janela (minúscula) -> nome */
const DOCKS = new Map([['plank', 'plank'], ['cairo-dock', 'cairo-dock'], ['docky', 'docky'], ['latte-dock', 'latte-dock'], ['lattedock', 'latte-dock']])
/** Desktops que desenham o painel dentro do próprio shell, sem janela de painel */
const SHELL_PANELS = ['cinnamon', 'gnome', 'gala']
const STRUT_PROPS = ['_NET_WM_STRUT_PARTIAL', '_NET_WM_STRUT']
const DEBOUNCE_MS = 300 // junta a rajada de avisos de quando um painel nasce ou muda

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 * @typedef {{ top: number, bottom: number, docks: string[] }} Panels docks: nomes dos docks conhecidos que estão na tela
 */

/** @type {Readonly<Panels>} */
const NO_PANELS = Object.freeze({ top: 0, bottom: 0, docks: [] })

/**
 * Mensagem `linuxDesktop` para a interface.
 * @param {{ name: string | null, docks: string[], limits: { dock: boolean, appBar: boolean } }} desktop
 *   name: nome do gerenciador de janelas; docks: `panels.docks`; limits: o que ele deixa fazer (com appBar false se recusou a reserva)
 */
function desktopMessage({ name, docks, limits }) {
  /** @type {('dock' | 'reserve')[]} */ const missing = []
  if (!limits.dock) missing.push('dock')
  if (!limits.appBar) missing.push('reserve')
  return { type: 'linuxDesktop', name: name || '', otherDock: docks[0] || null, limits: missing }
}

/** Strut da janela: [left, right, top, bottom, ...] @param {import('./wm/x11').XConnection} conn @param {number} id */
async function strutOf(conn, id) {
  const partial = await conn.getCardinals(id, STRUT_PROPS[0])
  return partial.length ? partial : conn.getCardinals(id, STRUT_PROPS[1])
}

/** Medida que cabe num painel: de 1 px até menos da metade da tela (valor fora disso é strut torto) @param {number} px @param {Rect} monitor */
const plausible = (px, monitor) => (px > 0 && px < monitor.height / 2 ? px : 0)

/**
 * O que o strut tira do topo e da base DESTE monitor. O strut é medido da borda da tela X inteira, não da do monitor.
 * @param {number[]} strut @param {Rect} monitor @param {{ height: number }} root
 */
function strutEdges(strut, monitor, root) {
  // Faixa em x (só no strut parcial); 0 a 0 = o painel não preencheu, vale a largura toda
  const crosses = (/** @type {number} */ from, /** @type {number} */ to) => strut.length < 12 || (!from && !to) || (from < monitor.x + monitor.width && to >= monitor.x)
  const top = crosses(strut[8], strut[9]) ? (strut[2] || 0) - monitor.y : 0
  const bottom = crosses(strut[10], strut[11]) ? (strut[3] || 0) - (root.height - monitor.y - monitor.height) : 0
  return { top: plausible(top, monitor), bottom: plausible(bottom, monitor) }
}

/** @param {Rect} a @param {Rect} b */
const intersects = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * Janelas DOCK alheias na tela do notch, com o que reservam.
 * @param {import('./wm/x11').XConnection} conn @param {Rect} monitor @param {number[]} own janelas do notch
 * @returns {Promise<{ panels: Panels, windows: number[] }>} windows: as janelas achadas em qualquer tela, para observar
 */
async function scanPanels(conn, monitor, own) {
  const [listed, children, dockType, root] = await Promise.all([
    conn.getCardinals(conn.root, '_NET_CLIENT_LIST'),
    conn.children(conn.root), // há painel que o WM não gerencia e por isso não lista
    conn.atom('_NET_WM_WINDOW_TYPE_DOCK'),
    conn.geometry(conn.root),
  ])
  const ids = [...new Set([...listed, ...children])].filter((id) => !own.includes(id))
  const found = (await Promise.all(ids.map(async (id) => ((await conn.getCardinals(id, '_NET_WM_WINDOW_TYPE')).includes(dockType) ? id : 0)))).filter(Boolean)
  let top = 0
  let bottom = 0
  /** @type {Set<string>} */
  const docks = new Set()
  await Promise.all(found.map(async (id) => {
    const [rect, visible, klass, strut] = await Promise.all([conn.geometry(id), conn.isViewable(id), conn.getProperty(id, 'WM_CLASS'), strutOf(conn, id)])
    if (!rect || !visible) return
    const name = (klass ? decodeStringList(klass.data) : []).map((c) => DOCKS.get(c.toLowerCase())).find(Boolean)
    if (name) docks.add(name)
    if (!root || !intersects(rect, monitor)) return
    const edges = strutEdges(strut, monitor, root)
    top = Math.max(top, edges.top)
    bottom = Math.max(bottom, edges.bottom)
  }))
  return { panels: { top, bottom, docks: [...docks].sort() }, windows: found }
}

/**
 * Painéis e docks alheios que têm janela, na tela dada (pixels do X).
 * @param {import('./wm/x11').XConnection} conn @param {Rect} monitor @param {number[]} own @returns {Promise<Panels>}
 */
async function readPanels(conn, monitor, own) {
  return (await scanPanels(conn, monitor, own)).panels
}

/**
 * Quanto a área útil do WM perde no topo e na base do monitor. Por tela só com _GTK_WORKAREAS_D<área> (Mutter e Muffin);
 * _NET_WORKAREA é uma só para todas as telas, então só vale quando o monitor é a tela X inteira. null = não dá para saber.
 * @param {import('./wm/x11').XConnection} conn @param {Rect} monitor @returns {Promise<{ top: number, bottom: number } | null>}
 */
async function workAreaGap(conn, monitor) {
  const [desktop = 0] = await conn.getCardinals(conn.root, '_NET_CURRENT_DESKTOP')
  const perScreen = await conn.getCardinals(conn.root, `_GTK_WORKAREAS_D${desktop}`)
  /** @type {number[] | undefined} */
  let area
  if (perScreen.length >= 4) {
    for (let i = 0; i + 4 <= perScreen.length && !area; i += 4) {
      const [x, y, width, height] = perScreen.slice(i, i + 4)
      if (intersects({ x: x + width / 2, y: y + height / 2, width: 1, height: 1 }, monitor)) area = [x, y, width, height]
    }
  } else {
    const root = await conn.geometry(conn.root)
    if (!root || monitor.x || monitor.y || root.width !== monitor.width || root.height !== monitor.height) return null
    const all = await conn.getCardinals(conn.root, '_NET_WORKAREA')
    area = all.length >= desktop * 4 + 4 ? all.slice(desktop * 4, desktop * 4 + 4) : all.slice(0, 4)
  }
  if (!area || !area[2] || !area[3]) return null
  return { top: Math.max(0, area[1] - monitor.y), bottom: Math.max(0, monitor.y + monitor.height - (area[1] + area[3])) }
}

/**
 * Mantém a medida dos painéis em dia, por evento: lista de janelas, área útil e strut de cada painel (o que se esconde sozinho muda o dele).
 * @param {{ conn: import('./wm/x11').XConnection, kind: import('./wm/detect').WmKind, own: () => number[], monitor: () => Rect,
 *           ours: () => { strut: number, used: Set<number> }, onChange: (p: Panels) => void, log: (m: string) => void, debounceMs?: number }} deps
 *   monitor: tela do notch em pixels do X; ours: a reserva do notch em vigor e todas as que ele já pediu (reserve.js)
 */
function createPanelWatch({ conn, kind, own, monitor, ours, onChange, log, debounceMs = DEBOUNCE_MS }) {
  /** @type {Panels} */ let current = NO_PANELS
  /** base do painel do shell por tela, medida sem a nossa reserva @type {Map<string, number>} */
  const shellBottom = new Map()
  /** @type {Map<number, () => void>} */ const watches = new Map()
  /** @type {(() => void) | null} */ let stopRoot = null
  /** @type {NodeJS.Timeout | null} */ let debounce = null
  /** @type {Set<number>} */ let strutAtoms = new Set()
  let pending = Promise.resolve()
  let stopped = false

  /** Soma o painel do shell. A base só é aprendida quando a medida não é uma reserva nossa: a de agora ou uma antiga que o WM ainda não refez */
  async function addShell(/** @type {Panels} */ p, /** @type {Rect} */ mon) {
    const gap = await workAreaGap(conn, mon)
    const key = `${mon.x},${mon.y},${mon.width},${mon.height}`
    const { strut, used } = ours()
    if (gap && gap.bottom >= strut && !used.has(gap.bottom)) shellBottom.set(key, plausible(gap.bottom, mon))
    return { ...p, top: Math.max(p.top, gap ? plausible(gap.top, mon) : 0), bottom: Math.max(p.bottom, shellBottom.get(key) || 0) }
  }

  async function read() {
    if (stopped) return
    try {
      const mon = monitor()
      const found = await scanPanels(conn, mon, own())
      const next = SHELL_PANELS.includes(kind) ? await addShell(found.panels, mon) : found.panels
      if (stopped) return
      watch(found.windows)
      if (JSON.stringify(next) === JSON.stringify(current)) return
      if (next.top !== current.top || next.bottom !== current.bottom) log(`Painéis: topo ${next.top} px, base ${next.bottom} px`)
      current = next
      onChange(next)
    } catch (e) { log(`Painéis: ${e instanceof Error ? e.message : e}`) }
  }

  /** @param {number[]} ids */
  function watch(ids) {
    for (const [id, stop] of watches) if (!ids.includes(id)) { stop(); watches.delete(id) }
    for (const id of ids) if (!watches.has(id)) watches.set(id, conn.watchWindow(id, (ev) => { if (strutAtoms.has(ev.atom)) changed() }))
  }

  function changed() {
    if (debounce) clearTimeout(debounce)
    debounce = setTimeout(() => { debounce = null; refresh() }, debounceMs)
  }

  /** Relê agora (a tela do notch mudou); uma leitura por vez */
  function refresh() {
    pending = pending.then(read)
    return pending
  }

  async function start() {
    const rootAtoms = new Set(await Promise.all(['_NET_CLIENT_LIST', '_NET_WORKAREA'].map((n) => conn.atom(n))))
    strutAtoms = new Set(await Promise.all(STRUT_PROPS.map((n) => conn.atom(n))))
    stopRoot = conn.watchRoot((ev) => { if (rootAtoms.has(ev.atom)) changed() })
    await refresh()
  }

  function stop() {
    stopped = true
    if (stopRoot) { stopRoot(); stopRoot = null }
    if (debounce) { clearTimeout(debounce); debounce = null }
    for (const s of watches.values()) s()
    watches.clear()
  }

  return { start, stop, refresh, get panels() { return current } }
}

module.exports = { DOCKS, SHELL_PANELS, NO_PANELS, strutOf, strutEdges, readPanels, workAreaGap, createPanelWatch, desktopMessage }
