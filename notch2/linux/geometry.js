// @ts-check
'use strict'
// Contas da janela do notch (puras, sem Electron): tamanho por zoom, posição na tela e área clicável (CSS × zoom).
// A janela tem 900×420 DIPs (como no host do Windows) vezes o zoom do tamanho P/M/G.

const WINDOW_W = 900
const WINDOW_H = 420
const ZOOM = { P: 0.85, M: 1, G: 1.15 }
// Sem compositor (janela opaca) o que a interface desenha com transparência aparece preto: o brilho (GLOW_MARGIN = 30 px de CSS), as curvas
// do ombro (SHOULDER = 10) e os cantos arredondados de baixo. O recorte então segue o notch: tira a margem do brilho e arredonda os cantos
// de baixo em degraus de 1 px (raio 16, o menor dos raios da interface). Valores de ui/src/components/notch.tsx.
const OPAQUE = { margin: 30, shoulder: 10, radius: 16 }

/** @param {unknown} size 'P' | 'M' | 'G' (qualquer outra coisa vira M) */
function zoomFor(size) {
  return typeof size === 'string' && Object.prototype.hasOwnProperty.call(ZOOM, size) ? ZOOM[/** @type {'P'|'M'|'G'} */ (size)] : 1
}

/** @param {number} zoom */
function windowSize(zoom) {
  return { width: Math.round(WINDOW_W * zoom), height: Math.round(WINDOW_H * zoom) }
}

/** Deslocamento vertical do usuário (chave `linux.offsetY` do config): inteiro entre -100 e 400, padrão 0 @param {unknown} value */
function clampOffsetY(value) {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0
  return Math.min(400, Math.max(-100, n))
}

/**
 * Canto de cima à esquerda da janela: centralizada na tela (mais dx), colada no topo (mais offsetY).
 * @param {{ x: number, y: number, width: number, height: number }} display bounds da tela (não a área de trabalho: o notch fica por cima da barra)
 * @param {{ width: number, height: number }} size
 * @param {{ dx?: number, offsetY?: number }} [place]
 */
function windowPosition(display, size, { dx = 0, offsetY = 0 } = {}) {
  return { x: display.x + Math.round((display.width - size.width) / 2 + dx), y: display.y + offsetY }
}

const MAX_RECTS = 4

/** Retângulo de px de CSS com os 4 números finitos @param {any} r */
const validRect = (r) => Boolean(r) && [r.x, r.y, r.w, r.h].every((v) => typeof v === 'number' && Number.isFinite(v))

/**
 * Retângulos clicáveis em DIPs da janela, a partir do `bounds` da interface (px de CSS).
 * `rects` (só no Modo Dock: base e cartão) substitui o retângulo único quando tem de 1 a 4 itens, todos válidos; lista vazia, com mais
 * de 4 ou com algum inválido = só o retângulo que contém tudo (x, y, w, h), a mesma regra do host do Windows. Sempre devolve pelo menos 1×1.
 * `opaque`: janela sem compositor no Modo Notch colado no topo, recorte segue o notch (veja OPAQUE); retângulo pequeno demais
 * (notch escondido) fica como veio.
 * @param {{ x: number, y: number, w: number, h: number, rects?: { x: number, y: number, w: number, h: number }[] }} bounds
 * @param {number} zoom
 * @param {{ width: number, height: number }} size tamanho da janela, para não passar das bordas
 * @param {boolean} [opaque]
 * @returns {{ x: number, y: number, width: number, height: number }[]}
 */
function shapeRects(bounds, zoom, size, opaque = false) {
  const r = bounds.rects
  const list = Array.isArray(r) && r.length >= 1 && r.length <= MAX_RECTS && r.every(validRect) ? r : [bounds]
  const out = []
  for (const r of list) {
    if (![r.x, r.y, r.w, r.h].every((v) => typeof v === 'number' && Number.isFinite(v))) continue
    const stepped = opaque ? opaqueRects(r, zoom, size) : null
    if (stepped) { out.push(...stepped); continue }
    const rect = toDip(r, zoom, size)
    if (rect) out.push(rect)
  }
  return out.length ? out : [{ x: 0, y: 0, width: 1, height: 1 }]
}

/** Retângulo em px de CSS -> DIPs da janela (arredondado para fora, dentro das bordas) ou null se não sobrar área */
function toDip(r, zoom, size) {
  const x0 = Math.max(0, Math.floor(r.x * zoom))
  const y0 = Math.max(0, Math.floor(r.y * zoom))
  const x1 = Math.min(size.width, Math.ceil((r.x + r.w) * zoom))
  const y1 = Math.min(size.height, Math.ceil((r.y + r.h) * zoom))
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null
}

/**
 * Recorte do notch sem compositor: faixa de cima (com os ombros) + corpo sem a margem do brilho e com os cantos de baixo em degraus.
 * Devolve null se o retângulo não tem o tamanho de um notch com margem (ex.: só o mascote).
 */
function opaqueRects(r, zoom, size) {
  const { margin, shoulder, radius } = OPAQUE
  const w = r.w - 2 * margin
  const h = r.h - margin
  if (w <= 2 * shoulder + 2 || h <= shoulder + 2) return null
  const top = toDip({ x: r.x + margin, y: r.y, w, h: shoulder }, zoom, size)
  const body = toDip({ x: r.x + margin + shoulder, y: r.y + shoulder, w: w - 2 * shoulder, h: h - shoulder }, zoom, size)
  if (!top || !body) return null
  const rad = Math.max(1, Math.min(Math.round(radius * zoom), Math.floor(body.height / 2), Math.floor(body.width / 2)))
  const bottom = body.y + body.height
  const rects = [top]
  if (body.height <= rad) return [top, body]
  rects.push({ x: body.x, y: body.y, width: body.width, height: body.height - rad })
  // degraus: linha k (de cima para baixo) dos últimos `rad` px; linhas com o mesmo recuo viram um retângulo só
  let runStart = 0
  let runInset = -1
  for (let k = 0; k <= rad; k++) {
    const inset = k < rad ? Math.round(rad - Math.sqrt(rad * rad - (k + 0.5) * (k + 0.5))) : -2
    if (inset !== runInset) {
      if (runInset >= 0) rects.push({ x: body.x + runInset, y: bottom - rad + runStart, width: body.width - 2 * runInset, height: k - runStart })
      runStart = k
      runInset = inset
    }
  }
  return rects
}

/**
 * O cursor (coordenadas da tela, em DIPs) está dentro de algum retângulo clicável?
 * @param {{ x: number, y: number }} cursor
 * @param {{ x: number, y: number }} windowOrigin canto da janela na tela
 * @param {{ x: number, y: number, width: number, height: number }[]} rects
 */
function insideShape(cursor, windowOrigin, rects) {
  const lx = cursor.x - windowOrigin.x
  const ly = cursor.y - windowOrigin.y
  return rects.some((r) => lx >= r.x && lx < r.x + r.width && ly >= r.y && ly < r.y + r.height)
}

module.exports = { OPAQUE, MAX_RECTS, WINDOW_W, WINDOW_H, ZOOM, zoomFor, windowSize, clampOffsetY, windowPosition, shapeRects, insideShape }
