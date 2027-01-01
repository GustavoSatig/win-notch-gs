// Olhos do Neko seguindo o mouse (docs/planos/neko-vivo.md, NV1): para onde olhar (gazeOffset) e quem escreve no grupo .neko-gaze
// (createGaze). Sem React e sem DOM global: o svg, o relógio e o evento vêm de fora (testado com node). Nada em loop: um evento de
// mouse escreve no máximo a cada GAZE_THROTTLE_MS, e o único temporizador é o da volta ao centro, que se encerra

/** Quanto os olhos andam, em unidades do viewBox 64x64; step = passo do pixel art (só anda em múltiplos dele, sem passar do máximo) */
export interface GazeMax {
  x: number
  y: number
  step?: number
}

export const GAZE_MAX: GazeMax = { x: 3, y: 2 }
/** Com óculos (ou outro enfeite no rosto) os olhos andam menos, para não sair da lente */
export const GAZE_MAX_GLASSES: GazeMax = { x: 2.2, y: 1.5 }
export const GAZE_PIXEL_STEP = 2
/** Mouse a menos disto do meio do bicho (px): olhos no centro */
export const GAZE_DEAD_PX = 14
export const GAZE_THROTTLE_MS = 50
/** Sem movimento por este tempo, os olhos voltam ao centro (cobre também a saída do mouse que o WebView2 às vezes perde) */
export const GAZE_REST_MS = 1_500
/** Humores com olho aberto: os outros rostos têm olho fechado */
export const GAZE_MOODS: ReadonlySet<string> = new Set(['idle', 'working', 'waiting'])

export function gazeMax(glasses: boolean, crisp: boolean): GazeMax {
  const max = glasses ? GAZE_MAX_GLASSES : GAZE_MAX
  return crisp ? { ...max, step: GAZE_PIXEL_STEP } : max
}

/** Deslocamento dos olhos para o mouse em (dx, dy) px do meio do bicho: uma das 8 direções ou o centro [0, 0] */
export function gazeOffset(dx: number, dy: number, max: GazeMax): [number, number] {
  if (Math.hypot(dx, dy) < GAZE_DEAD_PX) return [0, 0]
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  const axis = (ratio: number, limit: number) => {
    const value = max.step
      ? (Math.abs(ratio) < 0.5 ? 0 : Math.sign(ratio) * Math.floor(limit / max.step) * max.step)
      : Math.round(ratio * limit * 100) / 100
    return value || 0 // sem -0
  }
  return [axis(Math.cos(angle), max.x), axis(Math.sin(angle), max.y)]
}

/** O que se lê do pointermove */
export interface GazeEvent {
  clientX: number
  clientY: number
  timeStamp: number
  target: unknown
}

/** Relógio e temporizador trocáveis no teste */
export interface GazeClock {
  now: () => number
  set: (fn: () => void, ms: number) => number
  clear: (id: number) => void
}

function clockOf(svg: Element): GazeClock {
  // temporizador da janela onde o Neko está: em "Os dois" o dock é outra janela, e a do notch pode estar escondida (temporizador lento)
  const view = svg.ownerDocument.defaultView ?? window
  return { now: () => performance.now(), set: (fn, ms) => view.setTimeout(fn, ms), clear: (id) => view.clearTimeout(id) }
}

/**
 * Olhos de um Neko: move recebe o pointermove (de qualquer janela; só vale o da janela do Neko) e stop volta ao centro e desarma.
 * O transform vai direto no elemento, sem estado do React; o grupo é procurado a cada vez (a troca de humor o remonta)
 */
export function createGaze(svg: Element, max: GazeMax, clock: GazeClock = clockOf(svg)) {
  let lookedAt = -Infinity
  let movedAt = 0
  let timer: number | null = null

  const eyes = () => svg.querySelector('.neko-gaze')
  const write = (group: Element, value: string | null) => {
    if (group.getAttribute('transform') === value) return
    if (value === null) group.removeAttribute('transform')
    else group.setAttribute('transform', value)
  }
  const center = () => {
    const group = eyes()
    if (group) write(group, null)
  }
  // um temporizador só: se o mouse andou depois de armado, arma o que falta
  const rest = () => {
    timer = null
    const left = movedAt + GAZE_REST_MS - clock.now()
    if (left > 0) timer = clock.set(rest, left)
    else center()
  }

  return {
    move(event: GazeEvent) {
      if ((event.target as Node | null)?.ownerDocument !== svg.ownerDocument) return
      movedAt = clock.now()
      if (event.timeStamp - lookedAt < GAZE_THROTTLE_MS) return
      const group = eyes()
      if (!group) return // rosto de olho fechado
      const box = svg.getBoundingClientRect()
      if (!box.width) return
      lookedAt = event.timeStamp
      const [x, y] = gazeOffset(event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2, max)
      const value = x || y ? `translate(${x} ${y})` : null
      write(group, value)
      if (value && timer === null) timer = clock.set(rest, GAZE_REST_MS)
    },
    stop() {
      if (timer !== null) clock.clear(timer)
      timer = null
      center()
    },
  }
}
