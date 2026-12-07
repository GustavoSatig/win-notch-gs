// @ts-check
'use strict'
// Trazer à frente a janela do projeto de uma sessão do Claude (o VS Code com o projeto no título).
// X11/EWMH: lista de janelas = _NET_CLIENT_LIST, título = _NET_WM_NAME, ativar = _NET_ACTIVE_WINDOW com origem 2 (pager: o WM sempre foca,
// inclusive em outra área de trabalho).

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

/** Janela do app Claude Desktop (título "Claude" ou começando por "Claude -"/"Claude |"): melhor esforço, o Desktop não é suportado oficialmente no Linux @param {{ id: number, title: string }[]} windows */
function matchClaudeDesktop(windows) {
  const hit = windows.find((w) => /^claude(\s*[-–|].*)?$/i.test(w.title.trim()))
  return hit ? hit.id : null
}

/** @param {import('./wm/x11').XConnection} conn @returns {Promise<{ id: number, title: string }[]>} */
async function listWindows(conn) {
  const ids = await conn.getCardinals(conn.root, '_NET_CLIENT_LIST')
  const out = []
  for (const id of ids) {
    const title = (await conn.getText(id, '_NET_WM_NAME')) ?? (await conn.getText(id, 'WM_NAME')) ?? ''
    out.push({ id, title })
  }
  return out
}

/**
 * @param {import('./wm/x11').XConnection} conn
 * @param {string} project
 * @param {{ origin?: string, log: (m: string) => void }} options
 */
async function focusProject(conn, project, { origin, log }) {
  const windows = await listWindows(conn)
  const id = origin === 'desktop' ? matchClaudeDesktop(windows) : matchWindow(windows, project)
  if (id === null) { log(`Foco: janela de '${project}' não encontrada`); return false }
  await conn.sendToRoot(id, '_NET_ACTIVE_WINDOW', [2, 0, 0])
  return true
}

module.exports = { matchWindow, matchClaudeDesktop, listWindows, focusProject }
