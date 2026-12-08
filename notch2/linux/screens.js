// @ts-check
'use strict'
// Telas (monitores) pelo `screen` do Electron: lista em ordem da esquerda para a direita, nome, chave estável, a tela do notch
// e a próxima (menu "Outra tela"). Mensagem `screens` no formato de ui/src/lib/screens.ts.
// Coordenadas do Electron em DIPs; o X11 usa pixels (escala única no X11: pixel = DIP × scaleFactor). Funções puras.

/**
 * @typedef {{ x: number, y: number, width: number, height: number }} Rect
 * @typedef {{ id: number, label?: string, internal?: boolean, bounds: Rect, workArea: Rect, scaleFactor: number }} ElectronDisplay
 * @typedef {{ key: string, name: string, primary: boolean, internal: boolean, bounds: Rect, workArea: Rect, scale: number }} ScreenInfo
 */

/**
 * @param {ElectronDisplay[]} displays @param {number | null} primaryId
 * @returns {ScreenInfo[]}
 */
function screenList(displays, primaryId) {
  const sorted = [...displays].sort((a, b) => a.bounds.x - b.bounds.x || a.bounds.y - b.bounds.y)
  const base = sorted.map((d, i) => (d.internal ? 'Tela do note' : (typeof d.label === 'string' && d.label.trim()) || `Tela ${i + 1}`))
  return sorted.map((d, i) => {
    const repeated = base.filter((n) => n === base[i]).length > 1
    return {
      key: String(d.id),
      name: repeated ? `${base[i]} (${i + 1})` : base[i],
      primary: d.id === primaryId,
      internal: Boolean(d.internal),
      bounds: { ...d.bounds },
      workArea: { ...d.workArea },
      scale: d.scaleFactor || 1,
    }
  })
}

/** Tela do notch: a escolhida, se existir; senão a principal; senão a primeira @param {ScreenInfo[]} list @param {string | null | undefined} wanted */
function pickScreen(list, wanted) {
  return list.find((s) => s.key === wanted) || list.find((s) => s.primary) || list[0] || null
}

/** Próxima tela da lista (ou a da chave pedida); null com uma tela só @param {ScreenInfo[]} list @param {string | null} current @param {string} [key] */
function nextScreen(list, current, key) {
  if (list.length < 2) return null
  if (key) return list.find((s) => s.key === key) || null
  const i = Math.max(0, list.findIndex((s) => s.key === current))
  return list[(i + 1) % list.length]
}

/** Mensagem `screens` @param {ScreenInfo[]} list @param {string | null} current */
function screensMessage(list, current) {
  const next = nextScreen(list, current)
  return {
    type: 'screens',
    screens: list.map((s) => ({ key: s.key, name: s.name, current: s.key === current, scale: Math.round(s.scale * 100) })),
    next: next ? next.key : null,
  }
}

/** Retângulo em DIPs -> pixels do X (escala única do X11) @param {Rect} r @param {number} scale */
function toPixels(r, scale) {
  return { x: Math.round(r.x * scale), y: Math.round(r.y * scale), width: Math.round(r.width * scale), height: Math.round(r.height * scale) }
}

/** Tela que contém o ponto (DIPs), ou a mais próxima @param {ScreenInfo[]} list @param {{ x: number, y: number }} p */
function screenAt(list, p) {
  let best = null
  let bestDist = Infinity
  for (const s of list) {
    const b = s.bounds
    const dx = p.x < b.x ? b.x - p.x : p.x >= b.x + b.width ? p.x - (b.x + b.width - 1) : 0
    const dy = p.y < b.y ? b.y - p.y : p.y >= b.y + b.height ? p.y - (b.y + b.height - 1) : 0
    const d = dx * dx + dy * dy
    if (d < bestDist) { best = s; bestDist = d }
  }
  return best
}

module.exports = { screenList, pickScreen, nextScreen, screensMessage, toPixels, screenAt }
