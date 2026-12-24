// Dock · esconder sozinho: a máquina de estados (pura; o relógio fica em hooks/use-dock-autohide.ts).
// Regras: docs/planos/notch-e-dock-juntos.md §8. Roda também no node --test (tools/testes/dock-esperto.test.mjs)

/** O mouse sai e, depois disto, o dock desce (sem cartão, aviso, atenção, arrasto nem teclado) */
export const AUTOHIDE_DELAY_MS = 800
/** O mouse parado na faixa da borda por este tempo faz o dock subir */
export const AUTOHIDE_WAKE_MS = 150
/** Altura da faixa que fica na borda com o dock escondido (px de CSS); a proteção da barra do Windows tem 4 px */
export const AUTOHIDE_STRIP_H = 8
/** Duração do deslize (s): subir e descer; com movimento reduzido, quase instantâneo */
export const AUTOHIDE_SLIDE_S = 0.2
export const AUTOHIDE_SLIDE_REDUCED_S = 0.08

export interface AutoHideNow {
  /** o recurso vale agora (ligado nos Ajustes, dock completo na tela) */
  enabled: boolean
  /** como está agora */
  hidden: boolean
  /** o mouse está na janela do dock (com o dock escondido, isso é a faixa da borda) */
  pointerIn: boolean
  /** algo prende o dock à mostra: cartão, aviso ao lado do Neko, janela pedindo atenção, arrasto de um ícone ou o teclado */
  held: boolean
}

/** O que fazer agora: `to` null = ficar como está; senão ir para `to` depois de `after` ms (0 = já) */
export interface AutoHideStep {
  to: 'shown' | 'hidden' | null
  after: number
}

export function autoHideStep(now: AutoHideNow): AutoHideStep {
  if (!now.enabled) return { to: now.hidden ? 'shown' : null, after: 0 }
  if (now.hidden) {
    // algo pediu o dock (cartão, aviso, atenção): sobe já; o mouse na faixa espera os 150 ms (passar por ela não acorda)
    if (now.held) return { to: 'shown', after: 0 }
    return now.pointerIn ? { to: 'shown', after: AUTOHIDE_WAKE_MS } : { to: null, after: 0 }
  }
  if (now.held || now.pointerIn) return { to: null, after: 0 }
  return { to: 'hidden', after: AUTOHIDE_DELAY_MS }
}

/** Retângulo da faixa de acordar (px da janela): da largura do dock (com as laterais clicáveis), na borda da tela */
export function wakeStrip(box: { x: number; w: number }, view: { h: number }, edge: 'top' | 'bottom'): { x: number; y: number; w: number; h: number } {
  return { x: box.x, y: edge === 'top' ? 0 : view.h - AUTOHIDE_STRIP_H, w: box.w, h: AUTOHIDE_STRIP_H }
}
