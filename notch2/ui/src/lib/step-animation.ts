// Gestos do Neko em passos: a animação do CSS anda a ~30 quadros por segundo no lugar dos 240 da tela (docs/planos/consumo-minimo.md, parte 2).
// O CSS continua dono do movimento e da duração; aqui só se escreve o tempo dele. Sem getAnimations, o CSS toca sozinho como antes.

/** Intervalo entre os passos (ms): ~30 por segundo */
export const GESTURE_STEP_MS = 33

/** Relógio e temporizador trocáveis no teste */
export interface StepClock {
  now: () => number
  every: (fn: () => void, ms: number) => number
  stop: (id: number) => void
}

function clockOf(root: Element): StepClock {
  // temporizador da janela onde o Neko está: em "Os dois" o dock é outra janela, e a do notch pode estar escondida (temporizador lento)
  const view = root.ownerDocument.defaultView ?? window
  return { now: () => performance.now(), every: (fn, ms) => view.setInterval(fn, ms), stop: (id) => view.clearInterval(id) }
}

/**
 * Pausa as animações `neko-*` dentro de root e avança o tempo delas em passos, até o fim da mais longa. O tempo vem do relógio, não da
 * contagem de passos: atraso não estica o gesto. Devolve a função que para
 */
export function playStepped(root: Element, stepMs = GESTURE_STEP_MS, clock: StepClock = clockOf(root)): () => void {
  if (typeof root.getAnimations !== 'function') return () => {}
  const playing: { animation: Animation; end: number }[] = []
  for (const animation of root.getAnimations({ subtree: true })) {
    if (!((animation as CSSAnimation).animationName ?? '').startsWith('neko-')) continue
    const end = Number(animation.effect?.getComputedTiming().endTime) // com o atraso do CSS dentro
    if (!Number.isFinite(end)) continue // em loop: fica com o CSS
    animation.pause()
    animation.currentTime = 0
    playing.push({ animation, end })
  }
  if (!playing.length) return () => {}

  const last = Math.max(...playing.map((p) => p.end))
  const started = clock.now()
  let id: number | null = null
  const stop = () => {
    if (id !== null) clock.stop(id)
    id = null
  }
  id = clock.every(() => {
    const elapsed = clock.now() - started
    for (const { animation, end } of playing) animation.currentTime = Math.min(elapsed, end)
    if (elapsed >= last) stop()
  }, stepMs)
  return stop
}
