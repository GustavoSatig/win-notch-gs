// Roda do mouse em cima do notch = volume do PC. Lógica pura (relógio injetado) para os testes; a ligação fica em hooks/use-wheel-volume.ts.
// Só a roda de mouse conta: no touchpad o sentido "natural" ficaria invertido e a inércia continuaria mudando o som.

/** Um clique da roda no Chromium (wheelDeltaY); não depende do zoom da página, ao contrário do deltaY */
export const WHEEL_NOTCH = 120
/** O gesto precisa começar em cima do notch: a roda só vale depois deste tempo (ms) com o mouse nele, e cada giro ignorado recomeça a conta */
export const WHEEL_ENTER_MS = 250
/** Giros seguidos são juntados por este tempo (ms) numa mensagem só */
export const WHEEL_BATCH_MS = 50
/** Teto de passos por mensagem (o host recusa mais); cada passo vale 2 pontos de volume */
export const WHEEL_MAX_STEPS = 5
/** Altura (px) do topo do painel aberto em que a roda vale: o cabeçalho, onde nada rola */
export const PANEL_WHEEL_H = 52

/** O que se lê do evento de roda (o wheelDeltaY só existe no Chromium) */
export interface WheelVolumeInput {
  wheelDeltaY?: number
  deltaX: number
  buttons: number
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  metaKey: boolean
}

/**
 * Cliques da roda neste evento: positivo = para cima (aumenta), negativo = para baixo, 0 = não é para o volume.
 * Mouse × touchpad: a roda de mouse anda em múltiplos exatos de 120; touchpad e mouse de rolagem contínua mandam valores quebrados e ficam de fora.
 * Movimento lateral é da troca de música (lib/swipe.ts); tecla ou botão apertado também não conta (o botão cobre o arrasto do notch).
 */
export function wheelNotches(event: WheelVolumeInput): number {
  if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey || event.buttons !== 0 || event.deltaX !== 0) return 0
  const delta = event.wheelDeltaY
  if (!delta || !Number.isFinite(delta) || delta % WHEEL_NOTCH !== 0) return 0
  return delta / WHEEL_NOTCH
}

export interface WheelGate {
  /** o mouse chegou no notch */
  enter(): void
  /** o mouse saiu do notch */
  leave(): void
  /** este giro vale? Ignorado, recomeça a espera */
  accept(): boolean
}

/** Quem vinha rolando a página e passou por cima do notch não mexe no som. Giro sem a chegada do mouse (o WebView2 às vezes perde a saída e não repete a chegada) conta como chegada */
export function createWheelGate(clock: () => number): WheelGate {
  let since: number | null = null
  return {
    enter() {
      since = clock()
    },
    leave() {
      since = null
    },
    accept() {
      const now = clock()
      if (since !== null && now - since >= WHEEL_ENTER_MS) return true
      since = now
      return false
    },
  }
}

export interface WheelBatch {
  add(notches: number): void
  /** passos juntados até aqui, de -5 a 5 (0 = nada a mandar), e zera a soma */
  take(): number
}

export function createWheelBatch(): WheelBatch {
  let sum = 0
  return {
    add(notches) {
      sum += notches
    },
    take() {
      const steps = Math.max(-WHEEL_MAX_STEPS, Math.min(WHEEL_MAX_STEPS, sum))
      sum = 0
      return steps
    },
  }
}

/** O ponto (clientY) está na faixa de cima do painel? `top` = topo do painel na janela */
export const inPanelHeader = (clientY: number, top: number): boolean => clientY >= top && clientY < top + PANEL_WHEEL_H
