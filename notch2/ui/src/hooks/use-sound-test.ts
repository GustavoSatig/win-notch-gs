import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { TONE_MS, type MicTestState } from '../lib/sound'

export type ToneSide = 'left' | 'right' | null

// Teste de som: abre o microfone enquanto o painel de teste está na tela e fecha ao sair
export function useSoundTest() {
  const [mic, setMic] = useState<MicTestState | null>(null)
  const [tone, setTone] = useState<ToneSide>(null)
  const timers = useRef<number[]>([])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'micTest') setMic(message)
      }),
    [],
  )
  useEffect(() => {
    send({ type: 'micTest', on: true })
    const pending = timers.current
    return () => {
      send({ type: 'micTest', on: false })
      pending.forEach((t) => window.clearTimeout(t))
    }
  }, [])

  const restartMic = useCallback(() => send({ type: 'micTest', on: true }), [])

  // Tom: esquerda e depois direita (o tempo é o mesmo do som gerado no host)
  const playTone = useCallback(() => {
    send({ type: 'soundTest' })
    timers.current.forEach((t) => window.clearTimeout(t))
    setTone('left')
    timers.current = [window.setTimeout(() => setTone('right'), 700), window.setTimeout(() => setTone(null), TONE_MS + 100)]
  }, [])

  const record = useCallback(() => {
    setMic((m) => (m ? { ...m, recording: true } : m))
    send({ type: 'micRecord' })
  }, [])

  return { mic, tone, playTone, record, restartMic }
}
