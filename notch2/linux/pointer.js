// @ts-check
'use strict'
// Devolver o foco ao app de antes sem o ponteiro pular de monitor.
// O i3 (e outros WMs), ao focar uma janela de OUTRO monitor, levam o ponteiro ao centro dele (i3: `mouse_warping output`, o padrão).
// O notch pega o foco no clique e o devolve à última janela ativa (window.js): com ela no outro monitor, o mouse saltava junto.
// Aqui: anota onde o ponteiro estava, faz a troca de foco e, se ele saltou longe logo depois, recoloca onde estava.
// Quem usa: window.js (giveFocusBack). A conversa com o X (pointer, warpPointer) fica em wm/x11.js.

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms))

/** Salto = ponteiro mais longe que isto (pixels do X) do ponto de partida; o salto de monitor passa de centenas de pixels */
const JUMP_PX = 150
/** Esperas até conferir o ponteiro (o WM leva o ponteiro logo depois de trocar o foco; a 2ª confere um WM mais lento) */
const SETTLE_MS = [40, 100]

/**
 * @typedef {{ pointer: () => Promise<{ x: number, y: number, button1: boolean } | null>, warpPointer: (x: number, y: number) => void }} PointerConn
 */

/**
 * Roda `action` (a troca de foco) e, depois dela, desfaz um salto do ponteiro. Espera só a ação: a conferência segue sozinha em `settled`.
 * Não recoloca se um botão do mouse está apertado (a pessoa está arrastando de propósito). `action` que falha propaga o erro.
 * @param {PointerConn} conn
 * @param {() => Promise<unknown>} action
 * @param {{ wait?: (ms: number) => Promise<unknown>, jumpPx?: number, settleMs?: number[], log?: (message: string) => void }} [opts] só os testes trocam
 * @returns {Promise<{ settled: Promise<boolean> }>} settled: true se recolocou o ponteiro (nunca rejeita)
 */
async function keepPointer(conn, action, opts = {}) {
  const wait = opts.wait || sleep
  const jump = opts.jumpPx ?? JUMP_PX
  const settleMs = opts.settleMs || SETTLE_MS
  const before = await conn.pointer().catch(() => null)
  await action()
  if (!before) return { settled: Promise.resolve(false) }
  const settled = (async () => {
    let restored = false
    for (const ms of settleMs) {
      await wait(ms)
      const now = await conn.pointer()
      if (!now || now.button1) continue
      if (Math.hypot(now.x - before.x, now.y - before.y) > jump) {
        conn.warpPointer(before.x, before.y)
        restored = true
        if (opts.log) opts.log(`ponteiro: voltou para ${before.x},${before.y} (o WM o levou para ${now.x},${now.y} ao trocar o foco)`)
      }
    }
    return restored
  })().catch(() => false)
  return { settled }
}

module.exports = { keepPointer, JUMP_PX, SETTLE_MS }
