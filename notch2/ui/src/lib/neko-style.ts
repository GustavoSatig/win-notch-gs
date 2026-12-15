import { createContext, useContext } from 'react'
import { MOODS, MOOD_ORDER, type Mood } from './moods'
import type { NekoMoodSettings, NekoSettings } from './settings'

// Estilo do Neko por humor (cor, brilho, ligado)

const DEFAULT_MOOD: NekoMoodSettings = { on: true, color: null, glow: null }

export const DEFAULT_NEKO: NekoSettings = {
  glow: true,
  moods: Object.fromEntries(MOOD_ORDER.map((id) => [id, DEFAULT_MOOD])) as Record<Mood, NekoMoodSettings>,
  species: 'neko',
  accessories: { head: null, face: null, neck: null },
  gestures: 'all',
}

/** As 10 cores da paleta do Neko */
export const NEKO_SWATCHES: { id: string; label: string; color: string }[] = [
  { id: 'violet', label: 'Violeta', color: '#8B7CFF' },
  { id: 'amber', label: 'Âmbar', color: '#F5A524' },
  { id: 'sky', label: 'Céu', color: '#38BDF8' },
  { id: 'green', label: 'Verde', color: '#34D399' },
  { id: 'slate', label: 'Cinza-azul', color: '#7C8AA5' },
  { id: 'orange', label: 'Laranja', color: '#FB923C' },
  { id: 'red', label: 'Vermelho', color: '#F87171' },
  { id: 'pink', label: 'Rosa', color: '#F472B6' },
  { id: 'yellow', label: 'Amarelo', color: '#FACC15' },
  { id: 'ice', label: 'Gelo', color: '#E5E7EB' },
]

/** Cor e brilho do humor: cor própria ou a do humor; brilho próprio ou o geral (generalGlow: o do Estilo; sem ele, o antigo do Neko) */
export function resolveMoodStyle(mood: Mood, neko: NekoSettings, generalGlow: boolean = neko.glow): { color: string; glow: boolean } {
  const m = neko.moods[mood]
  return { color: m?.color ?? MOODS[mood].color, glow: m?.glow ?? generalGlow }
}

/** O humor está ligado? "De boa" nunca desliga */
export function isMoodOn(mood: Mood, neko: NekoSettings): boolean {
  return mood === 'idle' || neko.moods[mood]?.on !== false
}

/** Ajustes do Neko para quem desenha o mascote (cor e brilho do humor) */
export const NekoStyleContext = createContext<NekoSettings>(DEFAULT_NEKO)

/** Quanto durou o último trabalho do Claude que terminou e ainda deixa o Neko Feliz (ms; 0 = nenhum): o pulinho vira duplo nos longos */
export const NekoWorkContext = createContext<number>(0)

export function useMoodStyle(mood: Mood) {
  return resolveMoodStyle(mood, useContext(NekoStyleContext))
}
