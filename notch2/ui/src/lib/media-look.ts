// Visual da música (parte pura, roda também no node --test): semente da faixa, barrinhas, onda e cor de destaque da capa
import type { MediaSession } from './media'

/** Chave que muda quando a faixa ou a capa muda (o host reenvia a mídia com a posição nova a cada tanto: isso não conta) */
export const artKey = (m: MediaSession) => `${m.id}|${m.title}|${m.artist}|${m.cover ?? ''}`
/** Chave do texto (título e artista) */
export const textKey = (m: MediaSession) => `${m.id}|${m.title}|${m.artist}`

/** Número estável de uma faixa (FNV-1a de "título|artista"): mesma música, mesmo desenho */
export function trackSeed(title: string, artist: string): number {
  let h = 0x811c9dc5
  const text = `${title}|${artist}`
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** `n` alturas entre 0,35 e 1 (a mesma semente dá sempre as mesmas) */
export function barHeights(seed: number, n: number): number[] {
  let s = seed || 1
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    // mulberry32
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296
    out.push(0.35 + r * 0.65)
  }
  return out
}

/** Traço de 3 px da onda: não deixar a ponta cortar */
export const WAVE_STROKE = 3

/** Linha reta do que ainda não tocou (px) */
export const REST_STROKE = 2
/** Tamanho do rótulo (a capa) em fração do disco */
export const DISC_LABEL = 0.64
/** Giro do disco tocando: 30°/s = uma volta em 12 s */
export const DISC_DEG_PER_S = 30
/** Maior passo de tempo aceito no giro (s): depois de o relógio parar o disco não dá um salto */
const DISC_MAX_DT = 0.2

/** Capa larga (vídeo 16:9, retrato): o lado maior passa de 1,15 do menor. Capa larga não vira disco. Sem tamanho válido = não é larga */
export function isWideCover(width: number, height: number): boolean {
  if (!(width > 0) || !(height > 0)) return false
  return Math.max(width, height) / Math.min(width, height) > 1.15
}

/** Próximo ângulo do disco (0 a 360) depois de `dt` segundos; `dt` fica entre 0 e 0,2 s (negativo não anda) */
export function nextDiscAngle(angle: number, dt: number): number {
  const step = Math.min(DISC_MAX_DT, Math.max(0, Number.isFinite(dt) ? dt : 0))
  const a = (Number.isFinite(angle) ? angle : 0) + DISC_DEG_PER_S * step
  return ((a % 360) + 360) % 360
}

/**
 * Caminho SVG de uma onda senoidal de `width` px de largura, com o comprimento `wavelength`.
 * Termina na altura em que começou e, se `width` é múltiplo de `wavelength`, o período de 0 a λ é igual ao de λ a 2λ
 * (deslizar λ px dá a volta sem emenda)
 */
export function wavePath(width: number, height: number, wavelength: number): string {
  const mid = height / 2
  const amp = Math.max(0, height / 2 - WAVE_STROKE / 2)
  const half = wavelength / 2
  const count = Math.max(1, Math.round(width / half))
  const f = (n: number) => Number(n.toFixed(2))
  let d = `M0 ${f(mid)}`
  for (let i = 0; i < count; i++) {
    const sign = i % 2 === 0 ? -1 : 1
    // curva quadrática: o pico fica na metade do caminho até o ponto de controle
    d += `Q${f(i * half + half / 2)} ${f(mid + sign * 2 * amp)} ${f((i + 1) * half)} ${f(mid)}`
  }
  return d
}

/** Luminosidade mínima da cor de destaque (para ler no fundo escuro) */
const MIN_LIGHTNESS = 0.7
/** Abaixo disto a capa é "sem cor" (preta, branca, cinza) e não dá destaque */
const MIN_CHROMA = 0.12

/**
 * Cor mais viva de uma imagem pequena (RGBA, como o getImageData devolve), clareada até 0,7 de luminosidade.
 * `null` quando a capa não tem cor (preta, branca, cinza): quem chama usa o branco de sempre
 */
export function pickAccent(pixels: ArrayLike<number>): string | null {
  let best: { h: number; s: number; l: number; chroma: number } | null = null
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue
    const r = pixels[i] / 255
    const g = pixels[i + 1] / 255
    const b = pixels[i + 2] / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const chroma = max - min
    if (chroma < MIN_CHROMA || (best && chroma <= best.chroma)) continue
    const l = (max + min) / 2
    const s = chroma / (1 - Math.abs(2 * l - 1) || 1)
    const h = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4
    best = { h: h * 60, s: Math.min(1, s), l, chroma }
  }
  if (!best) return null
  return hsl(best.h, best.s, Math.max(best.l, MIN_LIGHTNESS))
}

/** Alturas das 4 barrinhas do notch fechado, em px (4 a 14) */
export function barPixels(seed: number): number[] {
  return barHeights(seed, 4).map((h) => Math.round(4 + ((h - 0.35) / 0.65) * 10))
}

/** Altura mínima das barras da música que responde (parado, sem som): ainda se vê o desenho */
const LIVE_FLOOR = 0.15

/**
 * Escala vertical (0,15 a 1) de cada barra da música que responde, a partir do nível do som (0 a 100) e da semente da faixa:
 * cada faixa tem o seu desenho (as mesmas alturas relativas das barras do notch fechado) e o nível o enche. Nível ausente ou inválido = parado
 */
export function liveBars(level: number | null, seed: number, n = 4): number[] {
  const fill = level !== null && Number.isFinite(level) ? Math.min(100, Math.max(0, level)) / 100 : 0
  return barHeights(seed, n).map((h) => Number(Math.min(1, LIVE_FLOOR + (1 - LIVE_FLOOR) * fill * h).toFixed(3)))
}

function hsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    const v = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}
