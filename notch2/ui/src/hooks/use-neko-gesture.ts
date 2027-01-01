import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { onHostMessage } from '../lib/bridge'
import { onSurfaceEvent, queryAnyDoc } from '../lib/surface-docs'
import type { Mood } from '../lib/moods'
import { SKIN_LIMITS, REFERENCE_ANCHORS, SLOT_ANCHOR, type NekoAccessory, type NekoSkin } from '../lib/neko-skin'
import { faceFor } from '../lib/neko-skins'
import { shapesBox } from '../lib/neko-accessories'
import { NekoStyleContext, NekoWorkContext } from '../lib/neko-style'
import { createPresence, STRETCH_WAIT_MS } from '../lib/neko-presence'
import { demoAccepts, subscribeGesturePlay } from '../lib/neko-gesture-demo'
import { arrivalChoice, createGreeting, GREETING_KEY } from '../lib/neko-greeting'
import { playStepped } from '../lib/step-animation'

// Gestos do Neko: um movimento curto, uma vez só (≤ 1 s, só transform e opacity, em styles/neko-gestures.css).
// "Só nos eventos": na troca de humor (Feliz pulinho, ou pulinho duplo depois de um trabalho longo; Curioso inclina com "!";
//   Bravo tremida; Focado óculos descem; Com sono cochila com "Zzz").
// "Também de vez em quando": olhar pro lado ou mexer as orelhas a cada 30–60 s; balançar com a música a cada 8–12 s
//   (com o fone à vista); espreguiçar quando o Gustavo volta ao note (timers em JS, nada em loop no CSS).
// Aceno (wave): uma vez por dia, na primeira vez que o Neko aparece (notch aberto, janela à vista de novo ou o mouse no notch), com
//   "Só nos eventos" e "Também de vez em quando"; ganha do espreguiçar quando os dois vencem juntos (lib/neko-greeting.ts).
// Pausa com a janela escondida, Modo Jogo, menos movimento no sistema, painel aberto e arrasto.
// "Ver os gestos" (Ajustes › Neko › Aparência, lib/neko-gesture-demo.ts): toca o gesto pedido em qualquer Neko à vista, mesmo com
//   "Nenhum" e com o painel aberto (só o Neko de prévia dos Ajustes); as outras pausas valem.

export type GestureName = 'hop' | 'hop2' | 'wave' | 'tilt' | 'shake' | 'glasses' | 'look' | 'ears' | 'stretch' | 'snooze' | 'sway'
export type Box = [number, number, number, number]

/** Duração de cada gesto (igual ao CSS); a classe sai um pouco depois. O cochilo são 3 "Z" de SNOOZE_Z_MS, um a cada SNOOZE_STAGGER_MS */
export const GESTURE_MS: Record<GestureName, number> = { hop: 700, hop2: 900, wave: 900, tilt: 900, shake: 520, glasses: 480, look: 900, ears: 560, stretch: 800, snooze: 900, sway: 900 }

/** Amplitude cheia, em unidades do viewBox 64x64 (graus na inclinação e no balanço; fração no esticar); o fitGesture reduz para caber */
export const GESTURE_PEAK = { hop: 4, shrink: 0.08, squashX: 0.05, squashY: 0.08, tilt: 6, shake: 1.6, glasses: 5, look: 2, ears: 9, stretch: 0.08, sway: 5, snoozeRise: 2, snoozeDrift: 1, wave: 14, waveStep: 2 } as const

/** Trabalho do Claude que durou isto ou mais (do pedido ao fim) faz o pulinho duplo no lugar do simples */
export const LONG_WORK_MS = 2 * 60_000

/** Balançar com a música: espera de 8 a 12 s entre um balanço e o próximo */
export const SWAY_MIN_MS = 8_000
export const SWAY_SPAN_MS = 4_000

/** Cochilo: os 3 "Z" aparecem um depois do outro (o último termina em GESTURE_MS.snooze) */
export const SNOOZE_Z_MS = 600
export const SNOOZE_STAGGER_MS = 150
/** "Z" do cochilo (canto de cima à direita, em unidades do viewBox, na posição final): lado do Z e canto de cima à esquerda */
export const SNOOZE_Z = [{ x: 36.5, y: 21, size: 8.5 }, { x: 48, y: 13.5, size: 7 }, { x: 54.5, y: 5.5, size: 5 }] as const
/** Traço do "Z": contorno escuro por baixo e traço na cor do humor por cima (o contorno passa meia largura do traço do Z) */
export const SNOOZE_STROKE = { outline: 3, ink: 1.5 } as const

/** Caminho de um "Z" do cochilo */
export const snoozePath = (z: { x: number; y: number; size: number }) => `M${z.x} ${z.y}h${z.size}l${-z.size} ${z.size}h${z.size}`

/**
 * Patinha do aceno (unidades do viewBox 64x64): cápsula de w × (bottom − top) com o centro em cx (12 de largura e x = 51: com 10 e 52,5 ela some em 24 px), na cor do corpo e contorno na cor do humor,
 * girando em volta do pé (cx, bottom) para os dois lados (GESTURE_PEAK.wave graus); no pixel art ela anda GESTURE_PEAK.waveStep unidades
 * para os lados no lugar de girar. Fica na lateral direita, ao lado da cabeça e acima dos olhos (mais baixa ela tapa o olho direito),
 * dentro da caixa 2..62, e só existe durante o gesto
 */
export const WAVE_PAW = { cx: 51, top: 20, bottom: 34, w: 12, sw: 1.3 } as const

/** Variáveis de CSS do aceno: graus do giro e deslocamento lateral (um dos dois é zero: pixel art anda, os outros giram) */
export function waveVars(crisp: boolean): CSSProperties {
  return { '--neko-wave': crisp ? 0 : GESTURE_PEAK.wave, '--neko-wave-step': crisp ? GESTURE_PEAK.waveStep : 0 } as CSSProperties
}

/** Espera depois de abrir o notch antes do aceno do dia: dá tempo de a configuração do host (Gestos: Nenhum) chegar */
export const GREETING_SETTLE_MS = 1_200

/** Espreguiçar devido: espera para a janela e o mouse assentarem antes da primeira tentativa, e entre as tentativas enquanto não há hora livre */
const STRETCH_DELAY_MS = 400
const STRETCH_RETRY_MS = 1_500

/** Chão do bicho no viewBox: o pulinho amassa e a inclinação entorta a partir dele (nada sobe nem desce na inclinação) */
export const GROUND_Y = 58

/** Deslocamento máximo de qualquer ponto, em px de CSS (no pendurado e no sentado a região da janela corta) */
export const MAX_SHIFT_PX = 2

const IDLE_MIN_MS = 30_000
const IDLE_SPAN_MS = 30_000

/**
 * Gesto da troca de humor (null = nenhum); os óculos só descem se estiverem no rosto. workedMs = quanto durou o trabalho que
 * acabou de terminar (0 = não sei): a partir de LONG_WORK_MS o Feliz faz o pulinho duplo
 */
export function eventGesture(from: Mood, to: Mood, glasses: boolean, workedMs = 0): GestureName | null {
  if (from === to) return null
  if (to === 'done') return workedMs >= LONG_WORK_MS ? 'hop2' : 'hop'
  if (to === 'waiting') return 'tilt'
  if (to === 'limit') return 'shake'
  if (to === 'sleepy') return 'snooze'
  if (to === 'working') return glasses ? 'glasses' : null
  return null
}

/** Gestos de "de vez em quando" do bicho: orelhas só quando dá para girar as duas juntas (earPivot) */
export function idleGestures(earPivotOf: [number, number] | null): GestureName[] {
  return earPivotOf ? ['look', 'ears'] : ['look']
}

/** Próxima espera do "de vez em quando": 30 a 60 s */
export function idleDelay(random: () => number = Math.random): number {
  return IDLE_MIN_MS + Math.floor(random() * IDLE_SPAN_MS)
}

/** Próxima espera do balanço com a música: 8 a 12 s */
export function swayDelay(random: () => number = Math.random): number {
  return SWAY_MIN_MS + Math.floor(random() * SWAY_SPAN_MS)
}

const union = (a: Box | null, b: Box): Box => (a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b)

/**
 * Caixa do que o gesto mexe e que respeita a caixa 2..62 (corpo, bochechas, rosto do humor e enfeites à mostra).
 * Os indicadores (óculos, fone, mouse, raiva, suor) vão junto mas não entram: já foram desenhados encostando na borda
 */
export function drawnBox(skin: NekoSkin, mood: Mood, accessories: NekoAccessory[]): Box {
  let box: Box | null = skin.body.length ? shapesBox(skin.body) : null
  if ((mood === 'done' || mood === 'waiting') && skin.cheeks?.length) box = union(box, shapesBox(skin.cheeks))
  const { face, offset } = faceFor(skin, mood)
  const faceShapes = [...face.eyes, ...(face.rest ?? [])]
  if (faceShapes.length) box = union(box, shapesBox(faceShapes, offset[0], offset[1]))
  for (const a of accessories) {
    const anchor = SLOT_ANCHOR[a.slot]
    box = union(box, shapesBox(a.shapes, skin.anchors[anchor][0] - REFERENCE_ANCHORS[anchor][0], skin.anchors[anchor][1] - REFERENCE_ANCHORS[anchor][1]))
  }
  return box ?? [SKIN_LIMITS.min, SKIN_LIMITS.min, SKIN_LIMITS.max, SKIN_LIMITS.max]
}

/**
 * Pivô das orelhas (pé da caixa das formas "ears" do lado esquerdo): as orelhas giram juntas em volta dele e o lado espelhado
 * gira espelhado. null = sem orelha, pixel art (giro serrilha) ou orelha sem espelho (antena do robô)
 */
export function earPivot(skin: NekoSkin): [number, number] | null {
  const ears = skin.body.filter((s) => s.part === 'ears')
  if (skin.crisp || !ears.length || ears.some((s) => !s.mirror)) return null
  const [x0, , x1, y1] = shapesBox(ears.map((s) => ({ ...s, mirror: false })))
  return [Math.round(((x0 + x1) / 2) * 10) / 10, Math.round(y1 * 10) / 10]
}

export interface GestureFit {
  /** pulinho: subida dos pés (unidades) e quanto encolhe no alto (escala), para o chapéu não passar do topo */
  hop: number
  lift: number
  /** amassar no chão antes e depois do pulo: alargar e baixar (fração) */
  squashX: number
  squashY: number
  /** inclinação: graus de skew a partir do chão (o alto vai para a direita) */
  tilt: number
  /** tremida (unidades para cada lado) */
  shake: number
  /** esticar: fração a mais na altura (e a metade a menos na largura) a partir do chão, para o alto não passar do topo */
  stretch: number
  /** balançar: graus de skew a partir do chão para cada lado (o alto vai e volta) */
  sway: number
}

const floor2 = (n: number) => Math.max(0, Math.floor(n * 100) / 100)

/**
 * Amplitudes que cabem: nada sai da caixa 2..62 e nenhum ponto anda mais que MAX_SHIFT_PX no tamanho desenhado (size em px).
 * Com chapéu encostando no topo o pulinho encolhe um pouco no alto (os pés saem do chão, o chapéu fica onde está)
 */
export function fitGesture(box: Box, size: number): GestureFit {
  const { min, max } = SKIN_LIMITS
  const reach = (MAX_SHIFT_PX * 64) / size // unidades do viewBox que valem 2 px
  const [x0, y0, x1, y1] = box
  const tall = Math.max(1, GROUND_Y - y0) // do topo até o chão
  const below = Math.max(0, y1 - GROUND_Y) // o que passa do chão (laço, cachecol): encolher puxa para cima
  const hop = floor2(Math.min(GESTURE_PEAK.hop, reach - below * GESTURE_PEAK.shrink, y0 - min + tall * GESTURE_PEAK.shrink))
  const shrink = Math.ceil((Math.max(0, hop - (y0 - min)) / tall) * 1000) / 1000
  const half = Math.max(32 - x0, x1 - 32)
  const squashX = Math.min(GESTURE_PEAK.squashX, (32 - min) / (32 - x0) - 1, (max - 32) / (x1 - 32) - 1, reach / half)
  const squashY = Math.min(GESTURE_PEAK.squashY, reach / tall)
  const tan = Math.min(Math.tan((GESTURE_PEAK.tilt * Math.PI) / 180), (max - x1) / tall, reach / tall, below ? (x0 - min) / below : Infinity)
  // balanço: o mesmo skew da inclinação, mas para os dois lados (vale o lado mais apertado)
  const side = Math.min(x0 - min, max - x1)
  const swayTan = Math.min(Math.tan((GESTURE_PEAK.sway * Math.PI) / 180), side / tall, reach / Math.max(tall, below), below ? side / below : Infinity)
  // esticar: o topo sobe tall × fração (nunca passa do topo da caixa nem de 2 px); o que passa do chão desce below × fração
  const stretch = Math.min(
    GESTURE_PEAK.stretch,
    (y0 - min) / tall,
    reach / Math.max(tall, below),
    below ? Math.max(0, (max - GROUND_Y) / below - 1) : Infinity,
  )
  return {
    hop,
    lift: Math.round((1 - shrink) * 1000) / 1000,
    squashX: floor2(squashX),
    squashY: floor2(squashY),
    tilt: Math.max(0, Math.floor(((Math.atan(Math.max(0, tan)) * 180) / Math.PI) * 4) / 4),
    shake: floor2(Math.min(GESTURE_PEAK.shake, x0 - min, max - x1, reach)),
    stretch: Math.max(0, Math.floor(stretch * 1000) / 1000),
    sway: Math.max(0, Math.floor(((Math.atan(Math.max(0, swayTan)) * 180) / Math.PI) * 4) / 4),
  }
}

/** Variáveis de CSS que o styles/neko-gestures.css lê (números sem unidade; o pivô das orelhas em px do viewBox) */
export function gestureVars(fit: GestureFit, ears: [number, number] | null): CSSProperties {
  return {
    '--neko-hop': fit.hop,
    '--neko-lift': fit.lift,
    '--neko-sx': fit.squashX,
    '--neko-sy': fit.squashY,
    '--neko-tilt': fit.tilt,
    '--neko-shake': fit.shake,
    '--neko-stretch': fit.stretch,
    '--neko-sway': fit.sway,
    ...(ears ? { '--neko-ear-x': `${ears[0]}px`, '--neko-ear-y': `${ears[1]}px` } : null),
  } as CSSProperties
}

// ---------- Estado de pausa (fora do React: um ouvinte só para todos os Neko) ----------

let hostState = { game: false, dragging: false }
const hostListeners = new Set<() => void>()
let hostSubscribed = false

// ---------- Espreguiçar: o Gustavo voltou ao note (fora do React, como o resto) ----------

const presence = createPresence(() => Date.now())
/** Até quando um espreguiçar devido espera uma hora livre (0 = nenhum devido); arrivalVersion acorda quem está montado */
let stretchUntil = 0
let arrivalVersion = 0
const stretchListeners = new Set<() => void>()

function wakeArrival() {
  arrivalVersion++
  stretchListeners.forEach((l) => l())
}

function dueStretch() {
  stretchUntil = Date.now() + STRETCH_WAIT_MS
  wakeArrival()
}

// Aceno do dia: só o horário da próxima virada fica na memória (o mouse passando pelo notch não lê o disco).
// waveFrom = a partir de quando o aceno devido pode tocar; waveUntil = até quando espera uma hora livre (o mesmo prazo do espreguiçar)
const greeting = createGreeting({
  get: () => window.localStorage.getItem(GREETING_KEY),
  set: (day) => window.localStorage.setItem(GREETING_KEY, day),
})
let waveFrom = 0
let waveUntil = 0
let greetedOnOpen = false

/** O Neko apareceu (settle = espera antes de acenar): se falta acenar hoje e ainda não há um aceno esperando, abre a espera por hora livre */
function dueWave(now: number, settle: number) {
  if (now < waveUntil || !greeting.pending(now)) return
  waveFrom = now + settle
  waveUntil = waveFrom + STRETCH_WAIT_MS
  wakeArrival()
}

function subscribeStretch(listener: () => void) {
  stretchListeners.add(listener)
  return () => { stretchListeners.delete(listener) }
}

/** Janela voltando a ficar à vista e interação com o notch depois de muito tempo parado (só compara horários: nada roda sozinho) */
function watchPresence() {
  document.addEventListener('visibilitychange', () => {
    if (presence.hidden(document.hidden)) dueStretch()
    if (!document.hidden) dueWave(Date.now(), 0)
  })
  const seen = () => {
    if (presence.activity()) dueStretch()
    dueWave(Date.now(), 0)
  }
  // nas duas janelas de "Os dois": mexer só no dock também conta como presença
  for (const type of ['pointermove', 'pointerdown', 'keydown'] as const) onSurfaceEvent(type, seen, { capture: true, passive: true })
}

function subscribeHost(listener: () => void) {
  if (!hostSubscribed) {
    hostSubscribed = true
    watchPresence()
    // Modo Jogo e arrasto vêm do host; o ouvinte fica para sempre (o Neko sempre existe em algum lugar da tela)
    onHostMessage((message) => {
      if (message.type === 'game' && presence.game(message.on)) dueStretch()
      const next =
        message.type === 'game' ? { ...hostState, game: message.on }
          : message.type === 'placement' ? { ...hostState, dragging: message.dragging }
            : hostState
      if (next.game === hostState.game && next.dragging === hostState.dragging) return
      hostState = next
      hostListeners.forEach((l) => l())
    })
  }
  hostListeners.add(listener)
  return () => { hostListeners.delete(listener) }
}

const REDUCED = '(prefers-reduced-motion: reduce)'
const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia(REDUCED).matches

function subscribePage(listener: () => void) {
  const media = typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED) : null
  document.addEventListener('visibilitychange', listener)
  media?.addEventListener('change', listener)
  return () => {
    document.removeEventListener('visibilitychange', listener)
    media?.removeEventListener('change', listener)
  }
}
const pageQuiet = () => document.hidden || reducedMotion()

/** Neko parado de vez (os olhos não seguem o mouse): Gestos "Nenhum", janela escondida, menos movimento, Modo Jogo ou arrasto */
export function useNekoStill(): boolean {
  const { gestures } = useContext(NekoStyleContext)
  const host = useSyncExternalStore(subscribeHost, () => hostState)
  const quiet = useSyncExternalStore(subscribePage, pageQuiet)
  return gestures === 'none' || host.game || host.dragging || quiet
}

/**
 * Último humor mostrado pelo Neko da tela (pílula, dock, pendurado, sentado; não os do painel). No modo Notch o Feliz e o Curioso
 * chegam com o cartão (terminou, pedido) por cima da pílula: quando ela volta, o Neko faz o gesto que perdeu
 */
let shownMood: Mood | null = null

/** Painel aberto (no modo notch e no dock o .notch do painel fica com data-open="true") */
const panelOpen = () => queryAnyDoc('.notch[data-open="true"]') !== null

/** Agora não é hora de gesto: janela escondida, menos movimento, Modo Jogo, arrasto ou painel aberto (o teste dos gestos ignora o painel) */
function paused(ignorePanel = false): boolean {
  return pageQuiet() || hostState.game || hostState.dragging || (!ignorePanel && panelOpen())
}

/** O teste "Ver os gestos" não toca agora: janela escondida, menos movimento no sistema, Modo Jogo ou arrasto */
export const demoPaused = (): boolean => paused(true)

interface GestureOptions {
  mood: Mood
  /** óculos de trabalho à mostra (o gesto do Focado mexe neles) */
  glasses: boolean
  /** false = nunca gesticula (painel aberto com animação em loop, sombras) */
  enabled: boolean
  /** svg do Neko: dentro do painel aberto não arma o "de vez em quando" */
  target: RefObject<SVGSVGElement | null>
  /** pivô das orelhas do bicho (earPivot) */
  ears: [number, number] | null
  /** fone à vista (Claude trabalhando com música): o Neko balança de tempos em tempos */
  music: boolean
  /** Neko de prévia dos Ajustes: recebe o "Ver os gestos" mesmo dentro do painel aberto (os outros Nekos do painel não) */
  preview?: boolean
  /** patinha ocupada (computer use): o aceno não vem */
  hand?: boolean
}

/** Gesto em curso (classe neko-gesture-<nome> no grupo do bicho) ou null; forced = veio do "Ver os gestos" (vale com "Nenhum") */
export function useNekoGesture({ mood, glasses, enabled, target, ears, music, preview = false, hand = false }: GestureOptions): GestureName | null {
  const { gestures } = useContext(NekoStyleContext)
  const worked = useContext(NekoWorkContext)
  const [active, setActive] = useState<{ name: GestureName; forced: boolean } | null>(null)
  const busy = useRef(false)
  const endTimer = useRef<number | undefined>(undefined)
  const lastMood = useRef<Mood | null>(null)
  const live = useRef(false)
  const workedRef = useRef(worked)
  const handRef = useRef(hand)
  const host = useSyncExternalStore(subscribeHost, () => hostState)
  const quiet = useSyncExternalStore(subscribePage, pageQuiet)
  const due = useSyncExternalStore(subscribeStretch, () => arrivalVersion)
  const on = enabled && gestures !== 'none'

  // Põe o gesto em curso (no lugar do que estiver) e tira a classe um pouco depois do fim
  const run = useCallback((name: GestureName, forced: boolean) => {
    window.clearTimeout(endTimer.current)
    busy.current = true
    setActive({ name, forced })
    endTimer.current = window.setTimeout(() => {
      busy.current = false
      setActive(null)
    }, GESTURE_MS[name] + 40)
  }, [])

  const start = useCallback((name: GestureName) => {
    if (busy.current || paused()) return
    run(name, false)
  }, [run])

  useEffect(() => () => window.clearTimeout(endTimer.current), [])

  // "Ver os gestos": o gesto pedido toca já, com "Nenhum" e com o painel aberto, mas só nos Nekos que o gesto mexe (óculos no
  // rosto, orelhas que giram) e fora das outras pausas. Dentro do painel, só o Neko de prévia dos Ajustes
  useEffect(() => {
    if (!enabled) return
    return subscribeGesturePlay((name) => {
      const inPanel = Boolean(target.current?.closest('.notch[data-open="true"]'))
      if (name === 'wave' && handRef.current) return
      if (demoAccepts(name, { fit: { glasses, ears: ears !== null }, preview, inPanel, paused: paused(true) })) run(name, true)
    })
  }, [enabled, preview, glasses, ears, target, run])

  // Duração do último trabalho terminado, lida pelo efeito de baixo (declarado antes dele: o valor já é o desta renderização)
  useEffect(() => { workedRef.current = worked }, [worked])
  useEffect(() => { handRef.current = hand }, [hand])

  // Troca de humor: um gesto (no próximo ciclo, fora do efeito). Ao aparecer, o Neko da tela compara com o último humor mostrado
  useEffect(() => {
    if (lastMood.current === null) live.current = enabled && !target.current?.closest('.notch[data-open="true"]')
    const from = lastMood.current ?? (live.current ? shownMood : null) ?? mood
    lastMood.current = mood
    if (live.current) shownMood = mood
    if (!on) return
    const name = eventGesture(from, mood, glasses, workedRef.current)
    if (!name) return
    const timer = window.setTimeout(() => start(name), 0)
    return () => window.clearTimeout(timer)
  }, [mood, glasses, on, enabled, target, start])

  // De vez em quando: um timer de 30–60 s, só com a opção ligada e sem pausa (Modo Jogo, janela escondida: nenhum timer)
  const idle = on && gestures === 'all' && !host.game && !quiet
  useEffect(() => {
    if (!idle || target.current?.closest('.notch[data-open="true"]')) return
    const options = idleGestures(ears)
    let timer: number
    const arm = () => {
      timer = window.setTimeout(() => {
        start(options[Math.floor(Math.random() * options.length)])
        arm()
      }, idleDelay())
    }
    arm()
    return () => window.clearTimeout(timer)
  }, [idle, ears, target, start])

  // Balançar com a música: com o fone à vista, um balanço a cada 8–12 s (timer em JS; para quando a música ou o trabalho param)
  const swaying = idle && music
  useEffect(() => {
    if (!swaying || target.current?.closest('.notch[data-open="true"]')) return
    let timer: number
    const arm = () => {
      timer = window.setTimeout(() => {
        start('sway')
        arm()
      }, swayDelay())
    }
    arm()
    return () => window.clearTimeout(timer)
  }, [swaying, target, start])

  // Aceno do dia: a primeira vez que um Neko liga os gestos depois de abrir o notch deixa o aceno devido (com a espera da abertura)
  useEffect(() => {
    if (!on || greetedOnOpen) return
    greetedOnOpen = true
    dueWave(Date.now(), GREETING_SETTLE_MS)
  }, [on])

  // Chegada: o aceno do dia (Só nos eventos e Também de vez em quando) e o espreguiçar devido (só Também de vez em quando) esperam uma hora
  // livre (painel fechado, sem arrasto) por até STRETCH_WAIT_MS; sem nada devido, só uma checagem. Se os dois vencem juntos, o aceno
  // ganha e cancela o espreguiçar. O dia só é gravado quando o aceno sai (e relido na hora: a outra janela de "Os dois" pode ter acenado)
  useEffect(() => {
    if (!on) return
    let timer: number
    const choose = () => arrivalChoice({
      now: Date.now(), wavePending: greeting.pending(Date.now()), waveFrom, waveUntil, hand: handRef.current, stretchOn: gestures === 'all', stretchUntil,
    })
    const attempt = () => {
      let choice = choose()
      if (choice === null) return
      if (choice === 'settle') {
        timer = window.setTimeout(attempt, Math.max(50, waveFrom - Date.now()))
        return
      }
      if (!busy.current && !paused()) {
        if (choice === 'wave') {
          if (greeting.claim(Date.now())) {
            stretchUntil = 0
            start('wave')
            return
          }
          choice = choose() // outro Neko acenou primeiro: o espreguiçar também já foi cancelado por ele
        }
        if (choice === 'stretch') {
          stretchUntil = 0
          start('stretch')
          return
        }
        if (choice === null) return
      }
      timer = window.setTimeout(attempt, STRETCH_RETRY_MS)
    }
    timer = window.setTimeout(attempt, STRETCH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [on, gestures, due, start])

  const shown = shownGesture(active, enabled, on)
  // Antes do primeiro desenho com a classe do gesto: as animações dele andam em passos, não nos 240 quadros da tela
  useLayoutEffect(() => {
    if (shown && target.current) return playStepped(target.current)
  }, [shown, target])
  return shown
}

/**
 * Gesto que o Neko mostra: o de evento ou de "de vez em quando" só com a opção ligada (on); o do "Ver os gestos" (forced) vale com
 * qualquer escolha de Gestos, até "Nenhum", e só some se o Neko deixa de gesticular (enabled: painel com animação em loop, sombras)
 */
export function shownGesture(active: { name: GestureName; forced: boolean } | null, enabled: boolean, on: boolean): GestureName | null {
  return active && (active.forced ? enabled : on) ? active.name : null
}
