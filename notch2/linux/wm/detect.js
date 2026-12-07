// @ts-check
'use strict'
// Descobre qual gerenciador de janelas está rodando (EWMH: _NET_SUPPORTING_WM_CHECK → _NET_WM_NAME) e se há compositor.

/** @typedef {'i3' | 'cinnamon' | 'other'} WmKind */

/** @param {string | null} name @returns {WmKind} */
function classifyWm(name) {
  const n = String(name || '').toLowerCase()
  if (n === 'i3' || n.startsWith('i3 ')) return 'i3'
  if (n === 'muffin' || n.includes('cinnamon')) return 'cinnamon'
  return 'other'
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

module.exports = { classifyWm, detectWm, hasCompositor }
