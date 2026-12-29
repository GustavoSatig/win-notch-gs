// Áreas de trabalho virtuais do Windows: o controle "‹ 2/3 ›" do dock, do cabeçalho do painel e do notch fechado. Tudo puro (testes em tools/testes/areas.test.mjs).
import type { WindowsViewReason } from './windows-view'

/** Área atual e quantas existem; `blocked` = por que não dá para trocar agora */
export interface DesktopState {
  /** a partir de 1; 0 = nenhuma leitura (ou só uma área: nada aparece) */
  index: number
  count: number
  /** só para a dica do mouse (o host já limpa e corta em 40) */
  name: string | null
  blocked: WindowsViewReason | null
}

export type DesktopDir = 'prev' | 'next'

/** Sem controle: capacidade ausente, uma área só ou leitura ruim */
export const NO_DESKTOPS: DesktopState = { index: 0, count: 0, name: null, blocked: null }

export const DESKTOP_NAME_MAX = 40
export const DESKTOP_PREV_LABEL = 'Área de trabalho anterior'
export const DESKTOP_NEXT_LABEL = 'Próxima área de trabalho'

const BLOCK_TEXT: Record<WindowsViewReason, string> = {
  anticheat: 'com o anti-cheat aberto',
  game: 'no Modo Jogo',
  fullscreen: 'em tela cheia',
}

/** O que o host mandou -> estado. Qualquer coisa incoerente (não inteiro, menos de 2 áreas, índice fora de 1..count) vira "sem controle" */
export function normalizeDesktops(message: unknown): DesktopState {
  if (typeof message !== 'object' || message === null) return NO_DESKTOPS
  const raw = message as Record<string, unknown>
  const { index, count } = raw
  if (typeof index !== 'number' || typeof count !== 'number' || !Number.isInteger(index) || !Number.isInteger(count)) return NO_DESKTOPS
  if (count < 2 || index < 1 || index > count) return NO_DESKTOPS
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, DESKTOP_NAME_MAX) : null
  const blocked = typeof raw.blocked === 'string' && Object.hasOwn(BLOCK_TEXT, raw.blocked) ? (raw.blocked as WindowsViewReason) : null
  return { index, count, name, blocked }
}

/** O controle existe (duas ou mais áreas) */
export function hasDesktops(state: DesktopState): boolean {
  return state.count >= 2
}

/** Dá para dar o passo agora? Sem bloqueio, e a seta da ponta fica de fora (não dá a volta do fim para o começo) */
export function canStep(state: DesktopState, dir: DesktopDir): boolean {
  if (!hasDesktops(state) || state.blocked) return false
  return dir === 'prev' ? state.index > 1 : state.index < state.count
}

/** Dica do mouse: "Área de trabalho 2 de 3: Trabalho"; bloqueada acrescenta " · troca pausada com o anti-cheat aberto" (ou "no Modo Jogo", "em tela cheia") */
export function desktopTitle(state: DesktopState): string {
  const base = `Área de trabalho ${state.index} de ${state.count}${state.name ? `: ${state.name}` : ''}`
  return state.blocked ? `${base} · troca pausada ${BLOCK_TEXT[state.blocked]}` : base
}

/** Rótulo do botão de uma seta */
export function desktopStepLabel(dir: DesktopDir): string {
  return dir === 'prev' ? DESKTOP_PREV_LABEL : DESKTOP_NEXT_LABEL
}
