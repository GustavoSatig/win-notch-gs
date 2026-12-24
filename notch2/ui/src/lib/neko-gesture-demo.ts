import type { GestureName } from '../hooks/use-neko-gesture'

// "Ver os gestos" (Ajustes › Neko › Aparência): toca todos os gestos do Neko, um por vez, sem esperar os gatilhos.
// Parte pura (sem React, sem DOM): o canal "toque este gesto" (quem assina é o hook de cada Neko), a ordem, as esperas e o texto.
// O hook decide se o gesto vale para aquele Neko (óculos, orelhas) e quais pausas ainda valem (menos movimento, Modo Jogo, janela escondida).

/** Ordem em que o teste toca os gestos */
export const DEMO_ORDER: readonly GestureName[] = ['hop', 'hop2', 'wave', 'tilt', 'shake', 'glasses', 'look', 'ears', 'stretch', 'snooze', 'sway']

/** Espera entre o fim de um gesto e o começo do próximo */
export const DEMO_GAP_MS = 1_500

/** Nome de cada gesto na linha "Agora: ..." */
export const DEMO_LABEL: Record<GestureName, string> = {
  hop: 'Pulinho',
  hop2: 'Pulinho duplo',
  wave: 'Acenar',
  tilt: 'Inclinar com "!"',
  shake: 'Tremer',
  glasses: 'Óculos descendo',
  look: 'Olhar pro lado',
  ears: 'Mexer as orelhas',
  stretch: 'Espreguiçar',
  snooze: 'Cochilar com "Zzz"',
  sway: 'Balançar',
}

/** O que o bicho tem para o gesto mexer: os óculos de trabalho no rosto e as orelhas que giram juntas (earPivot) */
export interface DemoFit {
  glasses: boolean
  ears: boolean
}

/** O gesto se aplica a este bicho (óculos sem óculos e orelhas sem pivô não tocam) */
export const demoApplies = (name: GestureName, fit: DemoFit): boolean => (name === 'glasses' ? fit.glasses : name === 'ears' ? fit.ears : true)

/** Um Neko diante de um gesto do teste: o que ele tem, se é o de prévia, se está dentro do painel aberto e se há pausa (janela escondida,
 *  menos movimento, Modo Jogo, arrasto). A escolha de Gestos (Nenhum, Só nos eventos...) e o painel aberto não entram na conta:
 *  só o Neko de prévia toca dentro do painel e os outros Nekos do painel (lista de bichos, faixa de humores) ficam parados */
export interface DemoTarget {
  fit: DemoFit
  preview: boolean
  inPanel: boolean
  paused: boolean
}

/** Este Neko toca o gesto do teste */
export const demoAccepts = (name: GestureName, target: DemoTarget): boolean =>
  (target.preview || !target.inPanel) && demoApplies(name, target.fit) && !target.paused

/** Os gestos que tocam neste bicho, na ordem do teste */
export const demoSteps = (fit: DemoFit): GestureName[] => DEMO_ORDER.filter((name) => demoApplies(name, fit))

export interface DemoStep {
  name: GestureName
  /** posição do gesto entre os que tocam (0 = primeiro) */
  index: number
  /** quantos gestos tocam */
  total: number
}

/** Linha de andamento: "Agora: Pulinho (1 de 11)" */
export const demoText = (step: DemoStep): string => `Agora: ${DEMO_LABEL[step.name]} (${step.index + 1} de ${step.total})`

// ---------- Canal: quem assina recebe o gesto a tocar ----------

const listeners = new Set<(name: GestureName) => void>()

/** Assina os gestos do teste (o hook de cada Neko); devolve o cancelamento */
export function subscribeGesturePlay(listener: (name: GestureName) => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** Manda o gesto para todos os Nekos que assinaram */
export function playGesture(name: GestureName): void {
  listeners.forEach((listener) => listener(name))
}

// ---------- Sequência ----------

export interface DemoTimers {
  set: (fn: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
}

const REAL_TIMERS: DemoTimers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
}

interface DemoRun {
  steps: readonly GestureName[]
  /** duração de cada gesto (GESTURE_MS): o próximo só começa DEMO_GAP_MS depois que o gesto acaba */
  durationOf: (name: GestureName) => number
  /** quem toca o gesto (padrão: o canal dos Nekos) */
  play?: (name: GestureName) => void
  /** o gesto da vez, antes de tocar */
  onStep: (step: DemoStep) => void
  /** acabou sozinho (o último gesto terminou); parar à mão não chama */
  onEnd: () => void
  /** relógio (padrão: o da página); os testes trocam */
  timers?: DemoTimers
}

/** Toca os gestos um depois do outro e devolve o "parar" (cancela o que falta; o gesto em curso termina sozinho) */
export function runDemo({ steps, durationOf, play = playGesture, onStep, onEnd, timers = REAL_TIMERS }: DemoRun): () => void {
  let stopped = false
  let handle: unknown
  const finish = () => {
    if (stopped) return
    stopped = true
    onEnd()
  }
  const at = (index: number) => {
    if (stopped) return
    const name = steps[index]
    onStep({ name, index, total: steps.length })
    play(name)
    const last = index === steps.length - 1
    handle = timers.set(last ? finish : () => at(index + 1), durationOf(name) + (last ? 0 : DEMO_GAP_MS))
  }
  if (steps.length) at(0)
  else finish()
  return () => {
    stopped = true
    timers.clear(handle)
  }
}
