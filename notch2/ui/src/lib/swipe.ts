// Dois dedos para o lado no touchpad = trocar a faixa. Lógica pura (relógio injetado) para os testes.
// Uma troca por gesto: soma o deslocamento lateral, troca ao passar do limite e trava até o gesto acabar (a inércia do touchpad fica dentro da trava).

/** Deslocamento lateral somado (px) que conta como troca */
export const SWIPE_DISTANCE = 60
/** O lateral precisa ser esta vez maior que o vertical (gesto na diagonal é rolagem, não troca) */
export const SWIPE_RATIO = 1.5
/** Sem nenhum evento por este tempo (ms) o gesto acabou: zera a soma e solta a trava */
export const SWIPE_QUIET_MS = 180

export type SwipeAction = 'next' | 'prev'

export interface WheelInput {
  dx: number
  dy: number
  /** botões do ponteiro apertados (event.buttons): a onda e o arrasto do notch usam ponteiro com botão, então o gesto fica de fora */
  buttons: number
  shift: boolean
}

export interface Swipe {
  push(input: WheelInput): SwipeAction | null
  reset(): void
}

/** dedos para a esquerda (deltaX > 0) = próxima; para a direita = anterior (direção de rolagem do Windows) */
export function createSwipe(clock: () => number): Swipe {
  let sumX = 0
  let sumY = 0
  let last = Number.NEGATIVE_INFINITY
  let locked = false
  return {
    push({ dx, dy, buttons, shift }) {
      // Shift+roda é rolagem lateral de mouse; botão apertado é a onda ou o arrasto do notch; evento sem número não diz nada
      if (buttons !== 0 || shift || !Number.isFinite(dx) || !Number.isFinite(dy)) return null
      const now = clock()
      if (now - last > SWIPE_QUIET_MS) {
        sumX = 0
        sumY = 0
        locked = false
      }
      last = now // todo evento válido renova a trava, inclusive a inércia depois da troca
      if (locked) return null
      sumX += dx
      sumY += dy
      if (Math.abs(sumX) <= SWIPE_DISTANCE || Math.abs(sumX) < Math.abs(sumY) * SWIPE_RATIO) return null
      locked = true
      return sumX > 0 ? 'next' : 'prev'
    },
    reset() {
      sumX = 0
      sumY = 0
      last = Number.NEGATIVE_INFINITY
      locked = false
    },
  }
}

/** Passa o deslocamento do evento para pixels (linhas e páginas aparecem em mouses de roda; touchpad vem em pixels) */
export function wheelPixels(delta: number, mode: number): number {
  return delta * (mode === 1 ? 16 : mode === 2 ? 400 : 1)
}
