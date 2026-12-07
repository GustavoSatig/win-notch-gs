// @ts-check
'use strict'
// Trazer à frente a janela do projeto de uma sessão do Claude (o VS Code com o projeto no título) ou a de um app (player de mídia).
// X11/EWMH: lista de janelas = _NET_CLIENT_LIST, título = _NET_WM_NAME, classe = WM_CLASS, ativar = _NET_ACTIVE_WINDOW com origem 2
// (pager: o WM sempre foca, inclusive em outra área de trabalho).

const { decodeStringList } = require('./wm/x11')

/**
 * Primeira janela cujo título contém o projeto e o nome do app (sem diferenciar maiúsculas), como no host do Windows.
 * @param {{ id: number, title: string }[]} windows
 * @param {string} project
 * @param {string} [app]
 * @returns {number | null}
 */
function matchWindow(windows, project, app = 'Visual Studio Code') {
  const p = String(project || '').toLowerCase()
  const a = app.toLowerCase()
  if (!p) return null
  const hit = windows.find((w) => w.title.toLowerCase().includes(p) && w.title.toLowerCase().includes(a))
  return hit ? hit.id : null
}

/** Primeira janela do VS Code, de qualquer projeto (a Fila usa quando o projeto não aparece) @param {{ id: number, title: string }[]} windows */
function matchAnyVsCode(windows) {
  const hit = windows.find((w) => w.title.toLowerCase().includes('visual studio code'))
  return hit ? hit.id : null
}

/** Janela do app Claude Desktop (título "Claude" ou começando por "Claude -"/"Claude |"): melhor esforço, o Desktop não é suportado oficialmente no Linux @param {{ id: number, title: string }[]} windows */
function matchClaudeDesktop(windows) {
  const hit = windows.find((w) => /^claude(\s*[-–|].*)?$/i.test(w.title.trim()))
  return hit ? hit.id : null
}

/**
 * Janela de um app pela classe (WM_CLASS: instância ou classe), sem diferenciar maiúsculas. Ex.: "spotify", "firefox".
 * @param {{ id: number, classes?: string[] }[]} windows @param {string[]} names
 */
function matchClass(windows, names) {
  const wanted = names.map((n) => String(n || '').toLowerCase()).filter(Boolean)
  if (!wanted.length) return null
  const hit = windows.find((w) => (w.classes || []).some((c) => wanted.includes(c.toLowerCase())))
  return hit ? hit.id : null
}

/** @param {import('./wm/x11').XConnection} conn @param {{ classes?: boolean }} [o] @returns {Promise<{ id: number, title: string, classes?: string[] }[]>} */
async function listWindows(conn, { classes = false } = {}) {
  const ids = await conn.getCardinals(conn.root, '_NET_CLIENT_LIST')
  const out = []
  for (const id of ids) {
    const title = (await conn.getText(id, '_NET_WM_NAME')) ?? (await conn.getText(id, 'WM_NAME')) ?? ''
    /** @type {{ id: number, title: string, classes?: string[] }} */
    const w = { id, title }
    if (classes) {
      const p = await conn.getProperty(id, 'WM_CLASS')
      w.classes = p ? decodeStringList(p.data) : []
    }
    out.push(w)
  }
  return out
}

/** @param {import('./wm/x11').XConnection} conn @param {number} id */
async function activate(conn, id) {
  await conn.sendToRoot(id, '_NET_ACTIVE_WINDOW', [2, 0, 0])
  return true
}

/**
 * @param {import('./wm/x11').XConnection} conn
 * @param {string} project
 * @param {{ origin?: string, log: (m: string) => void, anyVsCode?: boolean }} options anyVsCode: sem o projeto, vale qualquer VS Code (Fila)
 */
async function focusProject(conn, project, { origin, log, anyVsCode = false }) {
  const windows = await listWindows(conn)
  let id = origin === 'desktop' ? matchClaudeDesktop(windows) : matchWindow(windows, project)
  if (id === null && anyVsCode && origin !== 'desktop') id = matchAnyVsCode(windows)
  if (id === null) { log(`Foco: janela de '${project}' não encontrada`); return false }
  return activate(conn, id)
}

/**
 * Traz a janela de um app pela classe (card de mídia: o player não tem Raise)
 * @param {import('./wm/x11').XConnection} conn @param {string[]} names @param {(m: string) => void} log
 */
async function focusApp(conn, names, log) {
  const id = matchClass(await listWindows(conn, { classes: true }), names)
  if (id === null) { log(`Foco: janela de '${names.filter(Boolean).join('/')}' não encontrada`); return false }
  return activate(conn, id)
}

module.exports = { matchWindow, matchAnyVsCode, matchClaudeDesktop, matchClass, listWindows, focusProject, focusApp }
