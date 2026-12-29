// Estilo do notch e do dock: fundo, borda e brilho (Ajustes › Estilo). Funções puras: rodam também no node --test (tools/testes/style.test.mjs)
import type { Capabilities } from './capabilities'
import type { GlowStrength, StyleSettings, SurfaceStyle } from './settings'
import type { GlassLevel } from './look'

/** Onde a superfície é desenhada: a caixa do Modo Notch (faixa, ilha, avisos, menus, painel), a base do dock ou o cartão em cima dele */
export type SurfaceKind = 'box' | 'dockBase' | 'card'
export const GLOW_STRENGTHS: GlowStrength[] = ['soft', 'medium', 'strong']

/** Padrão: o visual de antes do Estilo (degradê escuro com o tom do humor, borda e brilho do humor) */
export const DEFAULT_SURFACE: SurfaceStyle = {
  background: { color: '#191923', top: '#060609', moodTint: true },
  border: { on: true, color: 'mood', width: 1 },
  glow: { on: true, color: 'mood', strength: 'medium' },
}

export const DEFAULT_STYLE: StyleSettings = { dockSameAsNotch: true, notch: DEFAULT_SURFACE, dock: DEFAULT_SURFACE, limitOnEdge: true }

export interface StylePreset {
  id: string
  label: string
  surface: SurfaceStyle
  /** destaque que o tema traz (os 7 primeiros: branco) */
  accent: string
  /** vidro que o tema liga (só o tema Vidro; os outros deixam o ajuste como está) */
  glass?: GlassLevel
}

const surface = (color: string, top: string | null, moodTint: boolean, border: SurfaceStyle['border'], glow: SurfaceStyle['glow']): SurfaceStyle => ({ background: { color, top, moodTint }, border, glow })
// Tema com destaque próprio: borda e brilho na cor do destaque
const accented = (color: string, top: string, accent: string): StylePreset['surface'] => surface(color, top, false, { on: true, color: accent, width: 1 }, { on: true, color: accent, strength: 'soft' })

/** Temas prontos (o selecionado é deduzido comparando os valores: presetOf) */
export const STYLE_PRESETS: StylePreset[] = [
  { id: 'default', label: 'Padrão', surface: DEFAULT_SURFACE, accent: 'white' },
  { id: 'graphite', label: 'Grafite', surface: surface('#1F2023', '#0A0A0B', false, { on: true, color: 'neutral', width: 1 }, { on: true, color: 'mood', strength: 'soft' }), accent: 'white' },
  { id: 'midnight', label: 'Meia-noite', surface: surface('#141B2E', '#05070D', true, { on: true, color: 'mood', width: 1 }, { on: true, color: 'mood', strength: 'medium' }), accent: 'white' },
  { id: 'plum', label: 'Ameixa', surface: surface('#22152A', '#0A060D', true, { on: true, color: 'mood', width: 1 }, { on: true, color: 'mood', strength: 'medium' }), accent: 'white' },
  { id: 'forest', label: 'Floresta', surface: surface('#132219', '#050A07', true, { on: true, color: 'mood', width: 1 }, { on: true, color: 'mood', strength: 'medium' }), accent: 'white' },
  { id: 'minimal', label: 'Minimal', surface: surface('#0B0B0D', null, false, { on: false, color: 'neutral', width: 1 }, { on: false, color: 'mood', strength: 'medium' }), accent: 'white' },
  { id: 'neon', label: 'Neon', surface: surface('#050507', null, false, { on: true, color: 'mood', width: 2 }, { on: true, color: 'mood', strength: 'strong' }), accent: 'white' },
  { id: 'aurora', label: 'Aurora', surface: accented('#0B1416', '#030708', '#5EEAD4'), accent: '#5EEAD4' },
  { id: 'brasa', label: 'Brasa', surface: accented('#17100C', '#080504', '#FDBA74'), accent: '#FDBA74' },
  { id: 'lilas', label: 'Lilás', surface: accented('#14101C', '#06040A', '#C4B5FD'), accent: '#C4B5FD' },
  { id: 'gelo', label: 'Gelo', surface: accented('#0E1319', '#04060A', '#7DD3FC'), accent: '#7DD3FC' },
  // temas com cor que se vê no fundo (o fundo ainda é escuro: o texto branco passa de 7 de contraste)
  { id: 'rose', label: 'Rosé', surface: accented('#301D1D', '#130A0A', '#F2B8A8'), accent: '#F2B8A8' },
  { id: 'sakura', label: 'Sakura', surface: accented('#331626', '#14070F', '#F9A8D4'), accent: '#F9A8D4' },
  { id: 'oceano', label: 'Oceano', surface: accented('#0A2233', '#040C13', '#7DD3FC'), accent: '#7DD3FC' },
  { id: 'uva', label: 'Uva', surface: accented('#261A3D', '#0E0918', '#C4B5FD'), accent: '#C4B5FD' },
  // única exceção que liga o vidro (Ajustes › Aparência › Vidro): fundo escuro e neutro, para o papel de parede aparecer sem perder o contraste
  { id: 'glass', label: 'Vidro', surface: surface('#12161E', '#05070A', false, { on: true, color: 'neutral', width: 1 }, { on: true, color: 'neutral', strength: 'soft' }), accent: 'white', glass: 'soft' },
]

/** Cor da bolinha do tema: metade fundo e metade destaque nos temas com destaque próprio; nos outros, o degradê do fundo (topo → fundo) */
export function presetSwatch(p: StylePreset): string {
  if (p.accent.startsWith('#')) return `linear-gradient(135deg, ${p.surface.background.color} 50%, ${p.accent} 50%)`
  return `linear-gradient(180deg, ${p.surface.background.top ?? p.surface.background.color}, ${p.surface.background.color})`
}

/** Os 10 tons escuros da paleta do fundo (cor de baixo) */
export const BACKGROUND_SWATCHES: { label: string; color: string; top: string }[] = [
  { label: 'Carvão', color: '#191923', top: '#060609' },
  { label: 'Grafite', color: '#1F2023', top: '#0A0A0B' },
  { label: 'Preto', color: '#0B0B0D', top: '#030304' },
  { label: 'Meia-noite', color: '#141B2E', top: '#05070D' },
  { label: 'Ameixa', color: '#22152A', top: '#0A060D' },
  { label: 'Floresta', color: '#132219', top: '#050A07' },
  { label: 'Vinho', color: '#2A1418', top: '#0D0607' },
  { label: 'Petróleo', color: '#0F2226', top: '#050B0C' },
  { label: 'Café', color: '#241B14', top: '#0B0806' },
  { label: 'Ardósia', color: '#1C2230', top: '#080A0F' },
]

/** Cor de cima do degradê para uma cor de baixo: a da paleta (igual à dos temas) ou a própria cor bem mais escura */
export function gradientTop(color: string): string {
  const swatch = BACKGROUND_SWATCHES.find((s) => s.color === color.toUpperCase())
  return swatch ? swatch.top : mixHex('#000000', color.toUpperCase(), 0.38)
}

/** Cores fixas para a borda e o brilho (além de "humor" e "neutra") */
export const ACCENT_SWATCHES: { label: string; color: string }[] = [
  { label: 'Violeta', color: '#8B7CFF' },
  { label: 'Céu', color: '#38BDF8' },
  { label: 'Verde', color: '#34D399' },
  { label: 'Âmbar', color: '#F5A524' },
  { label: 'Rosa', color: '#F472B6' },
  { label: 'Gelo', color: '#E5E7EB' },
]

// ---------- Cor ----------
const HEX = /^#[0-9A-Fa-f]{6}$/

export const isHex = (value: unknown): value is string => typeof value === 'string' && HEX.test(value)

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)

/** #RRGGBB -> OKLab { L, a, b } */
export function hexToOklab(hex: string): { L: number; a: number; b: number } {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  }
}

/** OKLab -> #RRGGBB (fora do sRGB: cada canal preso entre 0 e 255) */
export function oklabToHex({ L, a, b }: { L: number; a: number; b: number }): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return '#' + rgb.map((c) => Math.round(Math.min(1, Math.max(0, toGamma(Math.max(0, c)))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()
}

/** Luminosidade máxima do fundo (OKLab): o texto da interface é branco fixo */
export const MAX_BACKGROUND_L = 0.4

/** Escurece uma cor clara demais para fundo (mantém o tom); cor já escura volta igual */
export function clampDark(hex: string): string {
  const color = hex.toUpperCase()
  const lab = hexToOklab(color)
  if (lab.L <= MAX_BACKGROUND_L) return color
  // reduz junto a croma: no L baixo a mesma croma sairia do sRGB
  const k = MAX_BACKGROUND_L / lab.L
  let out = oklabToHex({ L: MAX_BACKGROUND_L, a: lab.a * k, b: lab.b * k })
  // o arredondamento pode passar um fio do limite: desce de 0,005 em 0,005
  for (let L = MAX_BACKGROUND_L - 0.005; hexToOklab(out).L > MAX_BACKGROUND_L && L > 0; L -= 0.005) out = oklabToHex({ L, a: lab.a * k, b: lab.b * k })
  return out
}

/** Mistura duas cores #RRGGBB (t = 0: a primeira; 1: a segunda) */
export function mixHex(from: string, to: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16)
  return '#' + [1, 3, 5].map((i) => Math.round(ch(from, i) + (ch(to, i) - ch(from, i)) * t).toString(16).padStart(2, '0')).join('').toUpperCase()
}

// ---------- Brilho ----------
/** Uma sombra do brilho: deslocamento vertical, desfoque, espalhamento e % da cor (inset = por dentro) */
export interface GlowShadow {
  y: number
  blur: number
  spread: number
  mix: number
  inset?: boolean
}

export interface GlowLevel {
  /** opacidade do brilho parado (aberto, ele "respira" em volta disso) */
  opacity: number
  shadows: Record<SurfaceKind, GlowShadow[]>
}

/**
 * Sombras de cada força. A extensão (glowExtent) tem que caber na área clicável, que recorta o desenho:
 * caixa até 32 embaixo (margem de 30: os 2 px a mais são a ponta do desfoque, como antes do Estilo), 40 nos lados (margem 30 + ombros 10) e 30 em cima (ilha);
 * cartão em cima do dock até 8 embaixo (o vão até o dock); base do dock por dentro (0 para fora).
 * Desfoque nunca passa de 32 (custo de GPU).
 */
export const GLOW_TABLE: Record<GlowStrength, GlowLevel> = {
  soft: {
    opacity: 0.45,
    shadows: {
      box: [{ y: 10, blur: 26, spread: -12, mix: 100 }, { y: 3, blur: 12, spread: -6, mix: 60 }],
      card: [{ y: -6, blur: 22, spread: -14, mix: 100 }],
      dockBase: [{ y: -6, blur: 12, spread: -8, mix: 100, inset: true }],
    },
  },
  medium: {
    opacity: 0.6,
    shadows: {
      box: [{ y: 12, blur: 32, spread: -12, mix: 100 }, { y: 3, blur: 16, spread: -6, mix: 70 }],
      card: [{ y: -6, blur: 28, spread: -14, mix: 100 }, { y: -2, blur: 14, spread: -8, mix: 70 }],
      dockBase: [{ y: -8, blur: 16, spread: -8, mix: 100, inset: true }],
    },
  },
  strong: {
    opacity: 0.85,
    shadows: {
      box: [{ y: 8, blur: 32, spread: -10, mix: 100 }, { y: 0, blur: 24, spread: -4, mix: 60 }],
      card: [{ y: -8, blur: 32, spread: -16, mix: 100 }, { y: -2, blur: 18, spread: -10, mix: 70 }],
      dockBase: [{ y: -10, blur: 20, spread: -8, mix: 100, inset: true }, { y: 0, blur: 12, spread: -6, mix: 60, inset: true }],
    },
  },
}

/** Quanto o brilho passa da caixa (px) em cima, nos lados e embaixo */
export function glowExtent(strength: GlowStrength, kind: SurfaceKind): { top: number; side: number; bottom: number } {
  const out = { top: 0, side: 0, bottom: 0 }
  for (const s of GLOW_TABLE[strength].shadows[kind]) {
    if (s.inset) continue
    const reach = s.blur + s.spread
    out.top = Math.max(out.top, reach - s.y)
    out.side = Math.max(out.side, reach)
    out.bottom = Math.max(out.bottom, reach + s.y)
  }
  return out
}

/** box-shadow de uma força, na cor do brilho (var(--glow-c)) */
export function glowShadow(strength: GlowStrength, kind: SurfaceKind): string {
  return GLOW_TABLE[strength].shadows[kind]
    .map((s) => {
      const color = s.mix >= 100 ? 'var(--glow-c)' : `color-mix(in oklab, var(--glow-c) ${s.mix}%, transparent)`
      return `${s.inset ? 'inset ' : ''}0 ${s.y}px ${s.blur}px ${s.spread}px ${color}`
    })
    .join(', ')
}

// ---------- Ajustes ----------
const sameSurface = (a: SurfaceStyle, b: SurfaceStyle) =>
  a.background.color === b.background.color &&
  a.background.top === b.background.top &&
  a.background.moodTint === b.background.moodTint &&
  a.border.on === b.border.on &&
  a.border.color === b.border.color &&
  a.border.width === b.border.width &&
  a.glow.on === b.glow.on &&
  a.glow.color === b.glow.color &&
  a.glow.strength === b.glow.strength

/** Tema que bate com a superfície (null = Personalizado) */
export function presetOf(s: SurfaceStyle): string | null {
  return STYLE_PRESETS.find((p) => sameSurface(p.surface, s))?.id ?? null
}

/** Estilo do lado: o dock usa o do notch com "Mesmo estilo no dock" */
export function surfaceFor(style: StyleSettings, side: 'notch' | 'dock'): SurfaceStyle {
  return side === 'dock' && !style.dockSameAsNotch ? style.dock : style.notch
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const hexOr = (v: unknown, fallback: string) => (isHex(v) ? v.toUpperCase() : fallback)

/** Uma superfície como o host pode mandar: valor inválido vira o Padrão */
export function normalizeSurface(raw: unknown): SurfaceStyle {
  const d = DEFAULT_SURFACE
  const bg = obj(obj(raw).background)
  const border = obj(obj(raw).border)
  const glow = obj(obj(raw).glow)
  return {
    background: {
      color: hexOr(bg.color, d.background.color),
      top: bg.top === null ? null : hexOr(bg.top, d.background.top as string),
      moodTint: typeof bg.moodTint === 'boolean' ? bg.moodTint : d.background.moodTint,
    },
    border: {
      on: typeof border.on === 'boolean' ? border.on : d.border.on,
      color: border.color === 'mood' || border.color === 'neutral' ? border.color : hexOr(border.color, d.border.color),
      width: border.width === 2 ? 2 : 1,
    },
    glow: {
      on: typeof glow.on === 'boolean' ? glow.on : d.glow.on,
      color: glow.color === 'mood' ? 'mood' : hexOr(glow.color, d.glow.color),
      strength: GLOW_STRENGTHS.includes(glow.strength as GlowStrength) ? (glow.strength as GlowStrength) : d.glow.strength,
    },
  }
}

/** Estilo como o host pode mandar (ausente = Padrão nos dois lados) */
export function normalizeStyle(raw: unknown): StyleSettings {
  const r = obj(raw)
  return {
    dockSameAsNotch: r.dockSameAsNotch !== false,
    notch: normalizeSurface(r.notch),
    dock: normalizeSurface(r.dock),
    limitOnEdge: r.limitOnEdge !== false,
  }
}

// ---------- Desenho ----------
/**
 * Cor da linha do Modo fino: a da borda do Estilo (humor, neutra ou fixa); sem borda no Estilo (tema Minimal), a do humor.
 * É a única coisa que a linha desenha, então nunca fica sem cor. Valor de CSS (cor ou var(--mood)).
 */
export function thinLineColor(s: SurfaceStyle): string {
  if (!s.border.on || s.border.color === 'mood') return 'var(--mood)'
  return s.border.color === 'neutral' ? 'rgb(255 255 255 / 0.7)' : s.border.color
}

/** Sem transparência (Linux sem compositor): variante sólida, sem brilho nem ombros */
export const isSolid = (caps: Capabilities) => caps.caps.transparency === false

/** Variáveis CSS que as camadas (SurfaceLayers + index.css) leem; a cor do humor fica em --mood (com transição) */
export function styleVars(s: SurfaceStyle, moodColor: string, kind: SurfaceKind): Record<string, string> {
  const color = clampDark(s.background.color)
  const top = s.background.top === null ? color : clampDark(s.background.top)
  const accent = (c: string) => (c === 'mood' ? 'var(--mood)' : c)
  return {
    '--mood': moodColor,
    '--bg': color,
    '--bg-top': top,
    // parada do meio em 45%: 58% do caminho entre o topo e a cor (no Padrão dá o #111118 de antes)
    '--bg-mid': mixHex(top, color, 0.58),
    '--bg-tint': s.background.moodTint ? 'color-mix(in oklab, var(--mood) 10%, transparent)' : 'transparent',
    '--border-c': s.border.color === 'neutral' ? 'rgb(255 255 255 / 0.22)' : `color-mix(in oklab, ${accent(s.border.color)} 75%, transparent)`,
    '--border-w': `${s.border.width}px`,
    '--border-a': s.border.on ? '1' : '0',
    '--glow-c': accent(s.glow.color),
    '--glow-a': String(GLOW_TABLE[s.glow.strength].opacity),
    '--glow-shadow': glowShadow(s.glow.strength, kind),
  }
}
