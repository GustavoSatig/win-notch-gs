import { createContext, useContext, useEffect } from 'react'
import { accentVars, DEFAULT_LOOK, type LookSettings } from '../lib/look'

// Aparência em vigor (Ajustes › Aparência › Estilo): o Notch entrega por contexto e grava a cor de destaque no elemento raiz (--accent, --accent-ink, --accent-ui, --accent-fill).
// Sem provedor (celular, testes) vale o padrão: abas em ícone e destaque branco
export interface LookView extends LookSettings {
  /** cor de destaque como #RRGGBB para quem desenha imagem (a onda é um SVG, que não lê var()); null = branco ou a cor da capa (vem da própria capa) */
  hex: string | null
}
export const DEFAULT_LOOK_VIEW: LookView = { ...DEFAULT_LOOK, hex: null }
export const LookContext = createContext<LookView>(DEFAULT_LOOK_VIEW)

export function useLook(): LookView {
  return useContext(LookContext)
}

/** O que o contexto entrega: o ajuste mais o hex do destaque (o do humor muda com ele) */
export function lookView(look: LookSettings, mood: string): LookView {
  const hex = look.accent === 'mood' ? (/^#[0-9A-Fa-f]{6}$/.test(mood) ? mood : null) : look.accent === 'white' || look.accent === 'cover' ? null : look.accent
  return { ...look, hex }
}

/** Grava o destaque no elemento raiz (usar uma vez, no topo do notch). `mood` = cor do humor agora (#RRGGBB) */
export function useApplyLook(look: LookSettings, mood: string): void {
  const { accent } = look
  useEffect(() => {
    const root = document.documentElement
    const vars = accentVars(accent, mood)
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value)
    root.dataset.accent = accent === 'white' ? 'white' : 'custom'
  }, [accent, mood])
}

/** Capa que toca: a cor viva dela fica em --cover-accent (o destaque "Capa" lê); sem cor na capa, a última vale */
export function useCoverAccent(color: string | null): void {
  useEffect(() => {
    if (color) document.documentElement.style.setProperty('--cover-accent', color)
  }, [color])
}
