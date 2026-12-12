// Aviso "Tela vista": o celular está vendo a tela do PC. Estado que o host manda (screenShare) e os textos do chip e do cartão.
// Funções puras (só import type): rodam também no node --test (tools/testes/tela-vista.test.mjs)

export interface ScreenShare {
  on: boolean
  /** fim da sessão (ms desde 1970); 0 = o host não disse */
  until: number
  /** tela vista (0 = principal) */
  screen: number
}

export const NO_SCREEN_SHARE: ScreenShare = { on: false, until: 0, screen: 0 }

/** Por quanto tempo o cartão "O celular está vendo a tela" fica à mostra ao começar (clicar no chip reabre) */
export const SCREEN_CARD_MS = 6000

/** A mensagem do host conferida campo a campo; só `on === true` liga (qualquer outra coisa = desligado) */
export function parseScreenShare(message: { on?: unknown; until?: unknown; screen?: unknown }): ScreenShare {
  if (message.on !== true) return NO_SCREEN_SHARE
  const until = typeof message.until === 'number' && Number.isFinite(message.until) && message.until > 0 ? message.until : 0
  const screen = typeof message.screen === 'number' && Number.isInteger(message.screen) && message.screen >= 0 && message.screen <= 3 ? message.screen : 0
  return { on: true, until, screen }
}

/** Segundos que faltam (nunca negativo); sem prazo vale 0 */
export function screenShareLeft(share: ScreenShare, nowMs: number): number {
  if (!share.on || share.until <= 0) return 0
  return Math.max(0, Math.ceil((share.until - nowMs) / 1000))
}

/** "4:31" */
export function formatScreenLeft(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Qual tela: só diz o número quando não é a principal */
export function screenShareWhich(share: ScreenShare): string {
  return share.screen > 0 ? `Tela ${share.screen + 1}` : 'Tela principal'
}

/** Dica do chip do notch fechado */
export function screenShareTitle(share: ScreenShare): string {
  return `O celular está vendo a tela (${screenShareWhich(share)}). Clique para abrir o aviso`
}
