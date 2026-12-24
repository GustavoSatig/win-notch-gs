// Dock · ícones que crescem: o ícone sob o mouse sobe a 1,35× e os dois vizinhos a 1,15× (só `transform`, 120 ms).
// Funções puras: rodam também no node --test (tools/testes/dock-esperto.test.mjs). Regras: docs/planos/notch-e-dock-juntos.md §8
import type { MotionLevel } from './motion'

export const MAGNIFY_SCALE = 1.35
export const MAGNIFY_NEIGHBOR = 1.15
export const MAGNIFY_MS = 120
/** px a mais que a área clicável ganha para dentro da tela, só com o mouse no dock (o ícone crescido passa da borda do dock) */
export const MAGNIFY_POP = 12
/** quanto o ícone sobe (px) além de crescer: o do mouse e os vizinhos */
const LIFT = 5
const LIFT_NEIGHBOR = 2

/** O efeito vale agora? Ligado nos Ajustes, sem movimento reduzido (economia), fora do Modo Jogo e sem arrastar um ícone */
export function magnifyActive(o: { on: boolean; level: MotionLevel; game: boolean; dragging: boolean }): boolean {
  return o.on && o.level !== 'economy' && !o.game && !o.dragging
}

/** Escala do ícone da vaga `index` com o mouse na vaga `hover` (null = fora das vagas) */
export function magnifyScale(index: number, hover: number | null): number {
  if (hover === null || hover < 0) return 1
  const gap = Math.abs(index - hover)
  return gap === 0 ? MAGNIFY_SCALE : gap === 1 ? MAGNIFY_NEIGHBOR : 1
}

/** `transform` do ícone da vaga `index` (undefined = sem mudança); o ícone cresce de baixo para cima (para o lado de dentro da tela) */
export function magnifyTransform(index: number, hover: number | null, edge: 'top' | 'bottom' = 'bottom'): string | undefined {
  const scale = magnifyScale(index, hover)
  if (scale === 1) return undefined
  const lift = (scale === MAGNIFY_SCALE ? LIFT : LIFT_NEIGHBOR) * (edge === 'top' ? 1 : -1)
  return `translateY(${lift}px) scale(${scale})`
}

/** Quanto a área clicável do dock cresce para dentro da tela: só com o efeito valendo e o mouse no dock */
export function magnifyPop(active: boolean, pointerIn: boolean): number {
  return active && pointerIn ? MAGNIFY_POP : 0
}
