// Aviso "Tela vista" / "Tela controlada": o celular está vendo (ou vendo e controlando, com mouse e teclado) a tela do PC. Estado que o host manda (screenShare) e os textos do chip e do cartão.
// Funções puras (só import type): rodam também no node --test (tools/testes/tela-vista.test.mjs)

export interface ScreenShare {
  on: boolean
  /** fim da sessão (ms desde 1970); 0 = o host não disse */
  until: number
  /** tela vista (0 = principal) */
  screen: number
  /** o celular está controlando (mouse e teclado), não só vendo */
  control: boolean
  /** 'input' = touchpad e teclado do celular, sem ver a tela (inputShare); ausente = ver ou controlar a tela */
  mode?: 'input'
}

export const NO_SCREEN_SHARE: ScreenShare = { on: false, until: 0, screen: 0, control: false }

/** Por quanto tempo o cartão "O celular está vendo a tela" fica à mostra ao começar (clicar no chip reabre) */
export const SCREEN_CARD_MS = 6000

/** A mensagem inputShare do host conferida: só `on === true` liga; vira um aviso de controle (sem tela) */
export function parseInputShare(message: { on?: unknown; until?: unknown }): ScreenShare {
  if (message.on !== true) return NO_SCREEN_SHARE
  const until = typeof message.until === 'number' && Number.isFinite(message.until) && message.until > 0 ? message.until : 0
  return { on: true, until, screen: 0, control: true, mode: 'input' }
}

/** A mensagem do host conferida campo a campo; só `on === true` liga e só `control === true` marca o controle (qualquer outra coisa = desligado) */
export function parseScreenShare(message: { on?: unknown; until?: unknown; screen?: unknown; control?: unknown }): ScreenShare {
  if (message.on !== true) return NO_SCREEN_SHARE
  const until = typeof message.until === 'number' && Number.isFinite(message.until) && message.until > 0 ? message.until : 0
  const screen = typeof message.screen === 'number' && Number.isInteger(message.screen) && message.screen >= 0 && message.screen <= 3 ? message.screen : 0
  return { on: true, until, screen, control: message.control === true }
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
  if (share.mode === 'input') return 'Touchpad e teclado'
  return share.screen > 0 ? `Tela ${share.screen + 1}` : 'Tela principal'
}

/** Texto do chip: o aviso mais forte vale quando o celular controla */
export function screenShareChipLabel(share: ScreenShare): string {
  if (share.mode === 'input') return 'Controle pelo celular'
  return share.control ? 'Tela controlada' : 'Tela vista'
}

/** Título do cartão */
export function screenShareHeadline(share: ScreenShare): string {
  if (share.mode === 'input') return 'O celular está controlando o PC'
  return share.control ? 'O celular está controlando a tela' : 'O celular está vendo a tela'
}

/** Dica do chip do notch fechado */
export function screenShareTitle(share: ScreenShare): string {
  if (share.mode === 'input') return 'O celular está usando o PC como touchpad e teclado. Clique para abrir o aviso'
  return `${share.control ? 'O celular está controlando a tela (mouse e teclado)' : 'O celular está vendo a tela'} (${screenShareWhich(share)}). Clique para abrir o aviso`
}

/** Nome do botão [Parar] do cabeçalho do painel */
export function screenShareStopLabel(share: ScreenShare): string {
  if (share.mode === 'input') return 'Parar: o celular está controlando o PC'
  return share.control ? 'Parar: o celular está controlando a tela' : 'Parar: o celular está vendo a tela'
}
