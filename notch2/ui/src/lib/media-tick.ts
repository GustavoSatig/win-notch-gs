// Relógio único da música: a onda de progresso e o disco giram no mesmo passo (24 por segundo), num só setInterval.
// Liga no primeiro ouvinte e desliga no último; sem ouvinte (painel fechado) não existe nenhum temporizador

/** Passo do relógio (ms): 24 por segundo, para o monitor de 240 Hz não virar 240 quadros/s */
export const MEDIA_TICK_MS = 42

const listeners = new Set<(seconds: number) => void>()
let timer: ReturnType<typeof setInterval> | null = null

function step() {
  if (typeof document !== 'undefined' && document.hidden) return
  const seconds = performance.now() / 1000 // lido uma vez: igual para todos os ouvintes
  for (const fn of [...listeners]) fn(seconds)
}

/** Assina o relógio; devolve a função que cancela a assinatura */
export function onMediaTick(fn: (seconds: number) => void): () => void {
  listeners.add(fn)
  if (timer === null) timer = setInterval(step, MEDIA_TICK_MS)
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }
}
