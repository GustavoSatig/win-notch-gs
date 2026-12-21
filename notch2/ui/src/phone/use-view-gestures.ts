import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import {
  classifyTwoFingers,
  clampView,
  distance,
  doubleTapView,
  isDoubleTap,
  LONG_PRESS_MS,
  pinchView,
  SCROLL_EVERY_MS,
  TAP_SLOP_PX,
  TWO_TAP_MS,
  wheelFromDrag,
  type Point,
  type Size,
  type TwoFingers,
  type View,
} from './screen-logic'

// Gestos do visualizador da tela do PC (um e dois dedos), sobre eventos de ponteiro. A conta de cada gesto está em screen-logic.ts (testada); aqui só se
// acompanha os dedos e se chama o que o visualizador pediu. Todas as posições vão em coordenadas da caixa (px a partir do canto de cima à esquerda).
//   um dedo parado e solto           = toque (clique esquerdo no modo Controlar; dois toques rápidos = zoom 1× <-> 2,5× fora dele)
//   um dedo parado por 0,5 s         = clique direito (só no modo Controlar)
//   um dedo andando, com zoom > 1×   = arrasta a imagem
//   dois dedos abrindo ou fechando   = pinça (zoom de 1× a 4× em volta do ponto entre os dedos)
//   dois dedos juntos e andando      = rolagem no modo Controlar; arrasto da imagem fora dele
// Modo Touchpad (`pad`, só com o Controlar ligado): um dedo andando move o ponteiro (onPadMove com o quanto o dedo andou), um toque clica onde o ponteiro está (onPadTap),
// dois dedos que tocam e soltam rápido = clique direito (onPadRightTap), dois dedos andando = rolagem; segurar não faz nada.
// Um terceiro dedo, ou o dedo que sobra depois de dois, não faz nada até soltar tudo.

export interface ViewGestureOptions {
  /** caixa que recebe os dedos */
  boxRef: RefObject<HTMLDivElement | null>
  /** a imagem do quadro (o tamanho dela sem zoom é o que o dedo enxerga) */
  imgRef: RefObject<HTMLImageElement | null>
  view: View
  /** modo Controlar ligado */
  control: boolean
  onView: (view: View) => void
  onTap: (at: Point, button: 'left' | 'right') => void
  /** `wheel` em unidades de roda (negativo = para baixo); `first` = primeiro comando deste gesto (leva a posição dos dedos) */
  onScroll: (wheel: number, at: Point, first: boolean) => void
  /** Touchpad: o dedo anda e o ponteiro anda junto; os toques não dependem de onde o dedo está */
  pad?: boolean
  /** quanto o dedo andou desde o último aviso (px na caixa) */
  onPadMove?: (dx: number, dy: number) => void
  onPadTap?: () => void
  onPadRightTap?: () => void
}

type Gesture =
  | { kind: 'one'; start: Point; last: Point; t0: number; view0: View; moved: boolean; longPressed: boolean }
  | { kind: 'two'; start: { dist: number; center: Point }; t0: number; view0: View; mode: TwoFingers; lastY: number; pending: number; lastSentAt: number; sent: boolean }
  | { kind: 'idle' }

export interface Geometry {
  left: number
  top: number
  box: Size
  shown: Size
}

export function viewGeometry(box: HTMLElement | null, img: HTMLImageElement | null): Geometry | null {
  if (!box) return null
  const r = box.getBoundingClientRect()
  if (!(r.width > 0 && r.height > 0)) return null
  const shown = img && img.offsetWidth > 0 && img.offsetHeight > 0 ? { w: img.offsetWidth, h: img.offsetHeight } : { w: r.width, h: r.height }
  return { left: r.left, top: r.top, box: { w: r.width, h: r.height }, shown }
}

const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function useViewGestures(options: ViewGestureOptions) {
  const latest = useRef(options)
  const view = useRef(options.view)
  const pointers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const longTimer = useRef<number | undefined>(undefined)
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null)

  // Os eventos leem sempre as opções e o enquadramento de agora
  useEffect(() => {
    latest.current = options
    view.current = options.view
  })
  useEffect(
    () => () => {
      window.clearTimeout(longTimer.current)
    },
    [],
  )

  const emit = (next: View) => {
    view.current = next
    latest.current.onView(next)
  }
  const clearLong = () => {
    window.clearTimeout(longTimer.current)
    longTimer.current = undefined
  }
  const local = (e: ReactPointerEvent, g: Geometry): Point => ({ x: e.clientX - g.left, y: e.clientY - g.top })
  const pair = (): [Point, Point] | null => {
    const list = [...pointers.current.values()]
    return list.length >= 2 ? [list[0], list[1]] : null
  }

  const onPointerDown = (e: ReactPointerEvent) => {
    const g = viewGeometry(latest.current.boxRef.current, latest.current.imgRef.current)
    if (!g) return
    // Um ponteiro primário novo = começou outro gesto: o que ficou da anterior (um soltar que se perdeu) é esquecido
    if (e.isPrimary) {
      pointers.current.clear()
      gesture.current = null
      clearLong()
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ponteiro que já acabou: segue sem captura
    }
    const p = local(e, g)
    pointers.current.set(e.pointerId, p)
    const count = pointers.current.size
    if (count === 1) {
      const one: Gesture = { kind: 'one', start: p, last: p, t0: Date.now(), view0: view.current, moved: false, longPressed: false }
      gesture.current = one
      if (latest.current.control && !latest.current.pad) {
        longTimer.current = window.setTimeout(() => {
          if (gesture.current === one && !one.moved) {
            one.longPressed = true
            if ('vibrate' in navigator) navigator.vibrate(20)
            latest.current.onTap(one.start, 'right')
          }
        }, LONG_PRESS_MS)
      }
    } else if (count === 2) {
      clearLong()
      const two = pair()
      if (!two) return
      const center = middle(two[0], two[1])
      gesture.current = { kind: 'two', start: { dist: distance(two[0], two[1]), center }, t0: Date.now(), view0: view.current, mode: 'undecided', lastY: center.y, pending: 0, lastSentAt: 0, sent: false }
    } else {
      clearLong()
      gesture.current = { kind: 'idle' }
    }
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return
    const g = viewGeometry(latest.current.boxRef.current, latest.current.imgRef.current)
    const gst = gesture.current
    if (!g || !gst) return
    const p = local(e, g)
    pointers.current.set(e.pointerId, p)
    if (gst.kind === 'one') {
      if (!gst.moved && distance(p, gst.start) > TAP_SLOP_PX) {
        gst.moved = true
        gst.last = gst.start // o que o dedo andou até passar da folga também conta
        clearLong()
      }
      if (gst.moved && latest.current.control && latest.current.pad) {
        // Touchpad: o ponteiro anda o que o dedo andou (a imagem não se arrasta com um dedo)
        const dx = p.x - gst.last.x
        const dy = p.y - gst.last.y
        gst.last = p
        if (dx !== 0 || dy !== 0) latest.current.onPadMove?.(dx, dy)
        return
      }
      if (gst.moved && gst.view0.zoom > 1.001) emit(clampView({ zoom: gst.view0.zoom, x: gst.view0.x + p.x - gst.start.x, y: gst.view0.y + p.y - gst.start.y }, g.box, g.shown))
      return
    }
    if (gst.kind !== 'two') return
    const two = pair()
    if (!two) return
    const now = { dist: distance(two[0], two[1]), center: middle(two[0], two[1]) }
    if (gst.mode === 'undecided') {
      const mode = classifyTwoFingers(gst.start, now, latest.current.control)
      if (mode === 'undecided') return
      // A conta recomeça de onde os dedos estão: o limiar de decisão não vira salto na imagem
      gst.mode = mode
      gst.start = now
      gst.view0 = view.current
      gst.lastY = now.center.y
      return
    }
    if (gst.mode === 'pinch') {
      if (gst.start.dist > 0) emit(pinchView(gst.view0, g.box, g.shown, gst.start.center, now.center, gst.view0.zoom * (now.dist / gst.start.dist)))
      return
    }
    gst.pending += now.center.y - gst.lastY
    gst.lastY = now.center.y
    const t = Date.now()
    if (t - gst.lastSentAt < SCROLL_EVERY_MS) return
    const wheel = wheelFromDrag(gst.pending, view.current.zoom)
    if (wheel === 0) return
    gst.pending = 0
    gst.lastSentAt = t
    latest.current.onScroll(wheel, now.center, !gst.sent)
    gst.sent = true
  }

  const finish = (e: ReactPointerEvent, cancelled: boolean) => {
    const p = pointers.current.get(e.pointerId)
    if (!p) return
    pointers.current.delete(e.pointerId)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // já solto
    }
    const gst = gesture.current
    if (pointers.current.size > 0) {
      // Sobrou um dedo depois de dois (ou de três): nada até soltar todos
      clearLong()
      // Touchpad: dois dedos que tocaram e soltaram rápido, sem pinça nem rolagem = clique direito
      if (!cancelled && gst && gst.kind === 'two' && gst.mode === 'undecided' && pointers.current.size === 1 && latest.current.control && latest.current.pad && Date.now() - gst.t0 <= TWO_TAP_MS) latest.current.onPadRightTap?.()
      gesture.current = { kind: 'idle' }
      return
    }
    gesture.current = null
    clearLong()
    if (cancelled || !gst || gst.kind !== 'one' || gst.moved || gst.longPressed) return
    const now = Date.now()
    if (now - gst.t0 >= LONG_PRESS_MS && latest.current.control) return
    if (latest.current.control && latest.current.pad) {
      lastTap.current = null
      latest.current.onPadTap?.()
      return
    }
    if (latest.current.control) {
      lastTap.current = null
      latest.current.onTap(p, 'left')
      return
    }
    // Sem o modo Controlar o toque não faz nada; dois seguidos alternam o zoom
    const g = viewGeometry(latest.current.boxRef.current, latest.current.imgRef.current)
    const cur = { t: now, x: p.x, y: p.y }
    if (g && isDoubleTap(lastTap.current, cur)) {
      lastTap.current = null
      emit(doubleTapView(view.current, g.box, g.shown, p))
    } else lastTap.current = cur
  }

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: (e: ReactPointerEvent) => finish(e, false),
    onPointerCancel: (e: ReactPointerEvent) => finish(e, true),
  }
}
