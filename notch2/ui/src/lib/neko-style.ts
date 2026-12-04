import { createContext, useContext } from 'react'
import { MOODS, MOOD_ORDER, type Mood } from './moods'
import type { NekoMoodSettings, NekoSettings } from './settings'

// Estilo do Neko por humor (cor, brilho, ligado). Encaixe da Fase R: a Fase T preenche as regras de verdade.

const DEFAULT_MOOD: NekoMoodSettings = { on: true, color: null, glow: null }

export const DEFAULT_NEKO: NekoSettings = {
  glow: true,
  moods: Object.fromEntries(MOOD_ORDER.map((id) => [id, DEFAULT_MOOD])) as Record<Mood, NekoMoodSettings>,
}

/** Cor e brilho do humor (fase T: cor própria do humor e brilho próprio ou o geral) */
export function resolveMoodStyle(mood: Mood, neko: NekoSettings): { color: string; glow: boolean } {
  void neko
  return { color: MOODS[mood].color, glow: true }
}

/** O humor está ligado? (fase T: "De boa" nunca desliga) */
export function isMoodOn(mood: Mood, neko: NekoSettings): boolean {
  void mood
  void neko
  return true
}

/** Ajustes do Neko para quem desenha o mascote (a Fase T lê daqui a cor do humor) */
export const NekoStyleContext = createContext<NekoSettings>(DEFAULT_NEKO)

export function useMoodStyle(mood: Mood) {
  return resolveMoodStyle(mood, useContext(NekoStyleContext))
}
