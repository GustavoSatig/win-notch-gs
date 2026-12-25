// @ts-check
'use strict'
// Reserva de espaço na base da tela para o Dock · Completo: janelas maximizadas param acima do dock.
//   - Cinnamon e outros WMs EWMH: _NET_WM_STRUT_PARTIAL na própria janela do notch (bottom = px reservados, faixa = a tela do notch).
//     Strut é medido da borda de baixo da tela X inteira: só funciona em monitor encostado nela (senão não reserva e avisa no log).
//     Por isso soma o painel de outro programa que esteja embaixo (panels.js). Com uma tela só, confere depois se o WM aceitou.
//   - i3 ≥ 4.22: `gaps bottom all set <px>` pelo IPC (vale para todas as áreas de trabalho e todas as telas), reaplicado quando nasce
//     uma área de trabalho nova (evento workspace "init"); ao devolver, volta ao valor de antes (guardado em i3-gaps.json até devolver).
//   - i3 < 4.22 (sem o comando gaps): janela-fantasma DOCK (InputOnly, nada desenhado) com a altura da reserva na base da tela;
//     o i3 a põe na dockarea de baixo da tela dela.
// Mesmas condições do Windows: Modo Dock e "Reservar espaço" da variante em uso ligado (dock.reserve no Completo, dock.reserveNeko
// no Neko; a altura é a do dock nas duas). "Esconder a barra" não existe no Linux.

const fs = require('node:fs')
const i3ipc = require('./wm/i3-ipc')
const { workAreaGap } = require('./panels')

// Medidas do dock em px de CSS (iguais às do host do Windows, placement.ps1 e dock.ps1)
const DOCK_PILL_H = 40
const DOCK_EDGE_GAP = 6
const DOCK_RESERVE_EXTRA = 4
const CHECK_MS = 1500 // tempo para o WM refazer a área útil antes de conferir a reserva

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 */

/**
 * Altura reservada em DIPs (0 = não reserva): Modo Dock e Os dois, com "Reservar espaço" da variante em uso (padrões da interface: Completo
 * reserva, reserve ligado; Neko só com reserveNeko === true).
 * @param {Record<string, any>} notch ajustes como a interface grava (inglês)
 * @param {number} zoom
 */
function reserveDip(notch, zoom) {
  const n = notch && typeof notch === 'object' ? notch : {}
  if (n.layout !== 'dock' && n.layout !== 'both') return 0
  const d = n.dock && typeof n.dock === 'object' ? n.dock : {}
  let on
  if (n.layout === 'both') {
    // Os dois: só vale "Reservar espaço" (sem olhar a variante) e o dock que se esconde sozinho não reserva nada
    on = d.reserve !== false && d.autoHide !== true
  } else {
    const variant = n.variant && typeof n.variant === 'object' ? n.variant.dock : undefined
    const full = variant === 'full' || (variant !== 'neko' && n.display !== 'dynamic')
    on = full ? d.reserve !== false : d.reserveNeko === true
  }
  if (!on) return 0
  return Math.ceil((DOCK_PILL_H + DOCK_EDGE_GAP + DOCK_RESERVE_EXTRA) * zoom)
}

/**
 * _NET_WM_STRUT_PARTIAL (12 números): left, right, top, bottom, left_start_y, left_end_y, right_start_y, right_end_y,
 * top_start_x, top_end_x, bottom_start_x, bottom_end_x. null se a tela não encosta na base da tela X (o strut não funcionaria).
 * @param {number} px altura em pixels do X @param {Rect} monitor tela do notch em pixels do X @param {{ width: number, height: number }} root
 * @param {number} [panel] painel de outro programa na base dessa tela (pixels do X): o dock fica acima dele
 */
function strutPartial(px, monitor, root, panel = 0) {
  if (px <= 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  if (monitor.y + monitor.height !== root.height) return null
  return [0, 0, 0, panel + px, 0, 0, 0, 0, 0, 0, monitor.x, monitor.x + monitor.width - 1]
}

/** Retângulo da janela-fantasma (i3 < 4.22): a faixa da reserva na base da tela @param {number} px @param {Rect} monitor */
function ghostRect(px, monitor) {
  return { x: monitor.x, y: monitor.y + monitor.height - px, width: monitor.width, height: px }
}

/**
 * Valor de `gaps bottom` em uso antes da reserva, lido da árvore do i3 (GET_TREE): o menor gaps.bottom das áreas de trabalho de
 * verdade (as internas começam com "__"). Sem o campo (i3 antigo ou formato diferente): 0. Formato do campo: suspeita, conferir no i3 real.
 * @param {any} tree
 */
function baseBottomGap(tree) {
  let found = /** @type {number | null} */ (null)
  /** @param {any} node */
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    if (node.type === 'workspace' && typeof node.name === 'string' && !node.name.startsWith('__')) {
      const b = node.gaps && Number.isFinite(node.gaps.bottom) ? Number(node.gaps.bottom) : null
      if (b !== null && (found === null || b < found)) found = b
    }
    for (const child of [...(Array.isArray(node.nodes) ? node.nodes : []), ...(Array.isArray(node.floating_nodes) ? node.floating_nodes : [])]) walk(child)
  }
  walk(tree)
  return Math.max(0, Math.round(found ?? 0))
}

/** @param {number} px */
const gapsCommand = (px) => `gaps bottom all set ${Math.max(0, Math.round(px))}`

/**
 * @param {{ wm: import('./wm/detect').WmKind, conn: import('./wm/x11').XConnection | null, xid: () => number, i3Socket: string | null,
 *           stateFile: string, log: (m: string) => void, onCheck?: (accepted: boolean) => void, checkMs?: number }} deps
 *   xid: janela do notch (strut nela); stateFile: i3-gaps.json (valor de antes da reserva, para devolver mesmo depois de uma queda);
 *   onCheck: o WM aceitou o strut ou não (só fora do i3 e com uma tela só; não é chamado quando não dá para saber)
 */
function createReserve({ wm, conn, xid, i3Socket, stateFile, log, onCheck, checkMs = CHECK_MS }) {
  let sig = ''
  let appliedPx = 0
  /** @type {boolean | null} */ let gapsOk = null
  /** @type {number | null} */ let base = null
  /** @type {(() => void) | null} */ let stopEvents = null
  /** @type {number} */ let ghost = 0
  /** strut em vigor (painel + reserva) e todos os já pedidos: panels.js não pode confundi-los com um painel */
  let strutPx = 0
  /** @type {Set<number>} */ const usedStruts = new Set()
  /** @type {NodeJS.Timeout | null} */ let checkTimer = null

  async function i3Gaps() {
    if (gapsOk === null) gapsOk = i3Socket ? i3ipc.supportsGaps(await i3ipc.version(i3Socket)) : false
    return gapsOk
  }

  function readState() {
    try { const v = JSON.parse(fs.readFileSync(stateFile, 'utf8')); return Number.isFinite(v.base) ? Number(v.base) : null } catch { return null }
  }

  /** Valor de antes: o que ficou gravado (o notch caiu com a reserva aplicada) ou o da árvore do i3 */
  async function baseGap() {
    if (base !== null) return base
    const saved = readState()
    if (saved !== null) base = saved
    else {
      try { base = baseBottomGap(await i3ipc.request(/** @type {string} */ (i3Socket), i3ipc.GET_TREE)) } catch { base = 0 }
      try { fs.writeFileSync(stateFile, JSON.stringify({ base })) } catch (e) { log(`Reserva (i3): ${e}`) }
    }
    return base
  }

  async function i3Run(command) {
    try {
      const reply = await i3ipc.runCommand(/** @type {string} */ (i3Socket), command)
      if (!reply.every((r) => r.success)) log(`Reserva (i3): "${command}" recusado: ${reply.map((r) => r.error || '').join(' ')}`)
    } catch (e) { log(`Reserva (i3): ${e instanceof Error ? e.message : e}`) }
  }

  /** Área de trabalho nova nasce com o gaps do config: reaplica */
  function watchWorkspaces() {
    if (stopEvents || !i3Socket) return
    stopEvents = i3ipc.subscribe(i3Socket, ['workspace'], (type, body) => {
      if (type === i3ipc.EVENT_WORKSPACE && body && body.change === 'init' && appliedPx > 0 && base !== null) i3Run(gapsCommand(base + appliedPx))
    }, (e) => { log(`Reserva (i3, eventos): ${e.message}`); stopEvents = null })
  }

  async function setStrut(values) {
    if (!conn) return
    await conn.setProperty32(xid(), '_NET_WM_STRUT_PARTIAL', 6 /* CARDINAL */, values)
  }

  function stopCheck() {
    if (checkTimer) { clearTimeout(checkTimer); checkTimer = null }
  }

  /** Confere pela área útil se o WM aceitou o strut @param {Rect} monitor */
  function scheduleCheck(monitor) {
    stopCheck()
    if (!conn || !onCheck || strutPx <= 0) return
    checkTimer = setTimeout(async () => {
      checkTimer = null
      try {
        const [gap, visible, root] = await Promise.all([workAreaGap(conn, monitor), conn.isViewable(xid()), conn.geometry(conn.root)])
        const single = root && root.width === monitor.width && root.height === monitor.height
        if (!gap || !visible || !single || strutPx <= 0) return // escondido na tela cheia, o WM solta o strut
        const accepted = gap.bottom >= strutPx
        if (!accepted) log('Reserva: o gerenciador de janelas não aceitou')
        onCheck(accepted)
      } catch (e) { log(`Reserva: ${e instanceof Error ? e.message : e}`) }
    }, checkMs)
  }

  async function setGhost(px, monitor) {
    if (!conn) return
    if (ghost) { conn.destroy(ghost); ghost = 0 }
    if (px <= 0) return
    const r = ghostRect(px, monitor)
    ghost = conn.createInputOnly(r)
    const dock = await conn.atom('_NET_WM_WINDOW_TYPE_DOCK')
    await conn.setProperty32(ghost, '_NET_WM_WINDOW_TYPE', 4 /* ATOM */, [dock])
    const strut = strutPartial(px, monitor, { width: 0, height: monitor.y + monitor.height }) || []
    await conn.setProperty32(ghost, '_NET_WM_STRUT_PARTIAL', 6, strut)
    conn.map(ghost)
  }

  /**
   * Aplica a reserva (só mexe se mudou). px em pixels do X; monitor e root em pixels do X.
   * @param {number} px @param {Rect} monitor @param {{ width: number, height: number }} root
   * @param {number} [panel] painel de outro programa na base da tela, em pixels do X (o i3 não usa)
   */
  async function apply(px, monitor, root, panel = 0) {
    const next = px > 0 ? `${px}|${monitor.x},${monitor.y},${monitor.width},${monitor.height}|${root.width}x${root.height}|${panel}` : ''
    if (next === sig) return false
    sig = next
    try {
      if (wm === 'i3') {
        if (await i3Gaps()) {
          if (px > 0) {
            const b = await baseGap()
            await i3Run(gapsCommand(b + px))
            watchWorkspaces()
          } else if (appliedPx > 0) {
            await i3Run(gapsCommand(await baseGap()))
            base = null
            try { fs.rmSync(stateFile, { force: true }) } catch {}
          }
        } else {
          await setGhost(px, monitor)
        }
      } else {
        const strut = strutPartial(px, monitor, root, panel)
        if (!strut) {
          log('Reserva: a tela do notch não encosta na base da tela X; o strut não funcionaria (sem reserva)')
          if (appliedPx <= 0) return false
          // a janela saiu de uma tela com reserva: sem zerar, a faixa da tela de antes continuaria presa
          stopCheck()
          strutPx = 0
          await setStrut(strutPartial(0, monitor, root))
          appliedPx = 0
          log('Reserva: espaço devolvido')
          return true
        }
        strutPx = px > 0 ? panel + px : 0
        if (strutPx) usedStruts.add(strutPx)
        await setStrut(strut)
        scheduleCheck(monitor)
      }
      if (px !== appliedPx) log(px > 0 ? `Reserva: ${px} px na base da tela (${wm})` : 'Reserva: espaço devolvido')
      appliedPx = px
      return true
    } catch (e) { log(`Reserva: ${e instanceof Error ? e.message : e}`); return false }
  }

  /** Devolve o espaço (fechar o notch, sair do Modo Dock) */
  async function release() {
    stopCheck()
    if (stopEvents) { stopEvents(); stopEvents = null }
    if (appliedPx > 0 || sig) await apply(0, { x: 0, y: 0, width: 0, height: 0 }, { width: 0, height: 0 })
    if (ghost && conn) { conn.destroy(ghost); ghost = 0 }
  }

  /** Ao abrir: uma reserva do i3 que ficou de uma queda (i3-gaps.json existe) volta ao valor de antes */
  async function recover() {
    const saved = readState()
    if (saved === null || wm !== 'i3' || !(await i3Gaps())) return
    await i3Run(gapsCommand(saved))
    try { fs.rmSync(stateFile, { force: true }) } catch {}
    log(`Reserva (i3): gaps de baixo devolvido para ${saved} (sobrou de uma execução anterior)`)
  }

  return { apply, release, recover, get px() { return appliedPx }, get ours() { return { strut: strutPx, used: usedStruts } } }
}

module.exports = { DOCK_PILL_H, DOCK_EDGE_GAP, DOCK_RESERVE_EXTRA, reserveDip, strutPartial, ghostRect, baseBottomGap, gapsCommand, createReserve }
