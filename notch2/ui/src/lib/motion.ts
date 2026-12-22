// Linguagem de movimento do notch: todas as molas e durações saem daqui (nenhum componente escreve a sua).
// Regras: o balanço (passar do ponto) só existe na altura e só ao crescer: na largura a janela cortaria; ao encolher cortaria o texto.
// Nada de blur animado (engasgou em GPU integrada) e nada em loop em repouso (a tela é de 240 Hz).
import type { TargetAndTransition, Transition } from 'motion/react'

export type MotionLevel = 'fluid' | 'balanced' | 'economy'
export type MotionChoice = 'auto' | MotionLevel

interface Spring {
  stiffness: number
  damping: number
  mass: number
}

/** Molas do notch (rigidez, amortecimento, massa) */
export const SPRINGS = {
  /** largura e posição ao crescer, no nível fluido: sem balanço */
  fluidGrow: { stiffness: 420, damping: 40, mass: 0.9 },
  /** altura ao crescer, no nível fluido: passa ~2,6 % do ponto */
  fluidHeight: { stiffness: 380, damping: 28, mass: 0.9 },
  /** encolher, no nível fluido: sem balanço */
  fluidShrink: { stiffness: 520, damping: 44, mass: 0.9 },
  /** a mola de sempre (nível equilibrado) */
  balanced: { stiffness: 420, damping: 36, mass: 0.9 },
  /** ponto da aba ativa */
  dot: { stiffness: 500, damping: 40, mass: 0.8 },
} as const satisfies Record<string, Spring>

const spring = (s: Spring): Transition => ({ type: 'spring', stiffness: s.stiffness, damping: s.damping, mass: s.mass })
const EASE_OUT = [0.22, 1, 0.36, 1] as const
const ECONOMY_SIZE: Transition = { duration: 0.12, ease: 'easeOut' }

/** Quem escolhe o nível: Modo Jogo sempre dá economia; depois vale a escolha; no automático, economia se o Windows pede menos movimento, senão fluido */
export function resolveMotion(i: { choice: MotionChoice; systemReduced: boolean; game: boolean }): MotionLevel {
  if (i.game) return 'economy'
  if (i.choice !== 'auto') return i.choice
  return i.systemReduced ? 'economy' : 'fluid'
}

/**
 * Transição da caixa: largura, altura, raios e posição (left). A altura tem mola própria (o único balanço permitido).
 * Sempre no formato { default, height }: o motion usa `default` nos demais valores
 */
export function sizeTransition(level: MotionLevel, dir: 'grow' | 'shrink'): Transition {
  if (level === 'economy') return { default: ECONOMY_SIZE, height: ECONOMY_SIZE }
  if (level === 'balanced') return { default: spring(SPRINGS.balanced), height: spring(SPRINGS.balanced) }
  if (dir === 'shrink') return { default: spring(SPRINGS.fluidShrink), height: spring(SPRINGS.fluidShrink) }
  return { default: spring(SPRINGS.fluidGrow), height: spring(SPRINGS.fluidHeight) }
}

/** Conteúdo que entra (o que nasce dentro da caixa) */
export const contentIn: Record<MotionLevel, { initial: TargetAndTransition; animate: TargetAndTransition; transition: Transition }> = {
  fluid: { initial: { opacity: 0, y: 6, scale: 0.98 }, animate: { opacity: 1, y: 0, scale: 1 }, transition: { duration: 0.2, ease: EASE_OUT, delay: 0.06 } },
  balanced: { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.16, ease: 'easeOut' } },
  economy: { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.08, ease: 'easeOut' } },
}

/** Conteúdo que sai */
export const contentOut: Record<MotionLevel, { exit: TargetAndTransition; transition: Transition }> = {
  fluid: { exit: { opacity: 0 }, transition: { duration: 0.1, ease: 'easeIn' } },
  balanced: { exit: { opacity: 0 }, transition: { duration: 0.1, ease: 'easeIn' } },
  economy: { exit: { opacity: 0 }, transition: { duration: 0.06, ease: 'easeIn' } },
}

/** Props de entrada e saída do conteúdo, prontas para o motion.div (a saída leva a própria transição dentro do `exit`) */
export function contentMotion(level: MotionLevel) {
  const i = contentIn[level]
  const o = contentOut[level]
  return { initial: i.initial, animate: i.animate, exit: { ...o.exit, transition: o.transition }, transition: i.transition }
}

/** Troca de aba (só entrada: animar a saída deixaria duas telas montadas). dir: -1 aba à esquerda, 1 à direita, 0 sem lado (só opacidade) */
export const paneIn: Record<MotionLevel, (dir: -1 | 0 | 1) => { initial: TargetAndTransition | false; animate: TargetAndTransition; transition: Transition }> = {
  fluid: (dir) => ({ initial: { opacity: 0, x: dir * 12 }, animate: { opacity: 1, x: 0 }, transition: { duration: 0.18, ease: EASE_OUT } }),
  balanced: () => ({ initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.12, ease: 'easeOut' } }),
  economy: () => ({ initial: false, animate: { opacity: 1 }, transition: { duration: 0 } }),
}

/** Atraso entre um cartão e o seguinte na Agora (s) */
export const STAGGER_S: Record<MotionLevel, number> = { fluid: 0.035, balanced: 0, economy: 0 }

/** Ponto da aba ativa */
export const dotTransition: Record<MotionLevel, Transition> = {
  fluid: spring(SPRINGS.dot),
  balanced: { duration: 0.12, ease: 'easeOut' },
  economy: { duration: 0 },
}

/** Quanto a mola passa do ponto, de 0 a 1 (zero se não balança): exp(-π·ζ / √(1-ζ²)), com ζ = amortecimento / (2·√(rigidez·massa)) */
export function overshoot(s: Spring): number {
  const zeta = s.damping / (2 * Math.sqrt(s.stiffness * s.mass))
  if (zeta >= 1) return 0
  return Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta))
}
