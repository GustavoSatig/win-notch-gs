// Aparência (Ajustes › Aparência › Estilo): movimento, abas e cor de destaque. Funções puras: rodam também no node --test (tools/testes/aparencia.test.mjs)
import type { MotionChoice } from './motion'

export type TabsLook = 'icons' | 'text'
/** Vidro: desligado, suave ou forte (config visual.vidro; o tema Vidro liga o suave). Os números moram em lib/glass.ts */
export type GlassLevel = 'off' | 'soft' | 'strong'

/** Valor de fora (config, host antigo): o que não vale vira desligado */
export function normalizeGlass(raw: unknown): GlassLevel {
  return raw === 'soft' || raw === 'strong' ? raw : 'off'
}
/** Cor de destaque: branco (o de sempre), a cor do humor, a da capa que toca ou uma cor fixa (#RRGGBB) */
export type AccentChoice = 'white' | 'mood' | 'cover' | string

export interface LookSettings {
  motion: MotionChoice
  tabs: TabsLook
  accent: AccentChoice
  /** vidro fosco: papel de parede da tela por baixo do fundo (Windows; lib/glass.ts) */
  glass: GlassLevel
}

export const DEFAULT_LOOK: LookSettings = { motion: 'auto', tabs: 'icons', accent: 'white', glass: 'off' }

const MOTIONS: MotionChoice[] = ['auto', 'fluid', 'balanced', 'economy']
const HEX = /^#[0-9A-Fa-f]{6}$/

/** Valor de fora (config, host antigo): o que não vale vira o padrão, campo a campo */
export function normalizeLook(raw: unknown): LookSettings {
  const r = raw !== null && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const accent = r.accent
  return {
    motion: MOTIONS.includes(r.motion as MotionChoice) ? (r.motion as MotionChoice) : DEFAULT_LOOK.motion,
    tabs: r.tabs === 'text' ? 'text' : 'icons',
    accent: accent === 'mood' || accent === 'cover' ? accent : typeof accent === 'string' && HEX.test(accent) ? accent.toUpperCase() : 'white',
    glass: normalizeGlass(r.glass),
  }
}

/** Escolhas de movimento, na ordem da página */
export const MOTION_OPTIONS: { id: MotionChoice; label: string; hint: string }[] = [
  { id: 'auto', label: 'Automático', hint: 'Fluido; econômico se o Windows pede menos movimento' },
  { id: 'fluid', label: 'Fluido', hint: 'Balanço leve na altura e entrada com deslize' },
  { id: 'balanced', label: 'Equilibrado', hint: 'A mola de sempre, sem deslizes' },
  { id: 'economy', label: 'Economia', hint: 'Quase sem animação' },
]

/** Cores fixas de destaque (além de Branco, Humor e Capa) */
export const ACCENT_COLORS: { label: string; color: string }[] = [
  { label: 'Água', color: '#5EEAD4' },
  { label: 'Brasa', color: '#FDBA74' },
  { label: 'Lilás', color: '#C4B5FD' },
  { label: 'Gelo', color: '#7DD3FC' },
  { label: 'Rosa', color: '#F472B6' },
  { label: 'Verde', color: '#34D399' },
  { label: 'Rosé', color: '#F2B8A8' },
  { label: 'Sakura', color: '#F9A8D4' },
]

// ---------- Contraste ----------
const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** Luminância relativa (WCAG) de #RRGGBB */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Razão de contraste (WCAG) entre duas cores #RRGGBB, de 1 a 21 */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// Preto puro: com ele e o branco, qualquer cor tem contraste >= 4,58 com um dos dois (com #0B0B0D, as cores perto de L 0,18 ficariam em 4,43)
export const INK_DARK = '#000000'
export const INK_LIGHT = '#FFFFFF'

/** Texto legível sobre a cor de destaque: o escuro ou o claro, o que tiver mais contraste */
export function accentInk(accent: string): string {
  return contrast(accent, INK_DARK) >= contrast(accent, INK_LIGHT) ? INK_DARK : INK_LIGHT
}

/** Verde de "ligado" dos interruptores quando o destaque é o branco (o de sempre) */
export const SWITCH_ON = '#34D399'
const WHITE = '#FFFFFF'

/**
 * Variáveis do destaque para o elemento raiz. `mood` é a cor do humor agora (hex); `cover` vem de `--cover-accent` (a mídia grava), sempre clara.
 * --accent: a cor; --accent-ink: texto sobre ela; --accent-ui: interruptores ligados; --accent-fill: trilho dos controles deslizantes
 */
export function accentVars(accent: AccentChoice, mood: string): Record<string, string> {
  if (accent === 'white') return { '--accent': WHITE, '--accent-ink': INK_DARK, '--accent-ui': SWITCH_ON, '--accent-fill': 'rgb(255 255 255 / 0.85)' }
  if (accent === 'cover') return { '--accent': 'var(--cover-accent, #FFFFFF)', '--accent-ink': INK_DARK, '--accent-ui': 'var(--cover-accent, #34D399)', '--accent-fill': 'var(--cover-accent, rgb(255 255 255 / 0.85))' }
  const color = accent === 'mood' ? (HEX.test(mood) ? mood : WHITE) : accent
  return { '--accent': color, '--accent-ink': accentInk(color), '--accent-ui': color, '--accent-fill': color }
}
