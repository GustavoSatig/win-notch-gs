import { useEffect, useRef, useState, type WheelEvent } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { WHEEL_BATCH_MS, createWheelBatch, createWheelGate, wheelNotches } from '../lib/wheel-volume'

/**
 * Roda do mouse no volume: quem usa liga `onEnter` e `onLeave` na chegada e na saída do mouse e `onWheel` só onde a roda vale (faixa, barra de volume, topo do painel).
 * Os giros são juntados por WHEEL_BATCH_MS e viram `volumeStep`; o host muda o volume e responde keyOsd (a barra do notch).
 * `onAccept` roda a cada giro que vale.
 */
export function useWheelVolume(onAccept: () => void) {
  const [gate] = useState(() => createWheelGate(Date.now))
  const [batch] = useState(() => createWheelBatch())
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  // O host avisa que o cursor saiu (o WebView2 às vezes perde o pointerleave)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'pointer' && !message.inside && message.surface !== 'dock') gate.leave()
      }),
    [gate],
  )

  const onWheel = (event: WheelEvent) => {
    const native = event.nativeEvent as globalThis.WheelEvent & { wheelDeltaY?: number }
    const notches = wheelNotches(native)
    if (notches === 0 || !gate.accept()) return
    onAccept()
    batch.add(notches)
    if (timer.current !== undefined) return
    timer.current = window.setTimeout(() => {
      timer.current = undefined
      const steps = batch.take()
      if (steps !== 0) send({ type: 'volumeStep', steps })
    }, WHEEL_BATCH_MS)
  }

  return { onEnter: gate.enter, onLeave: gate.leave, onWheel }
}
