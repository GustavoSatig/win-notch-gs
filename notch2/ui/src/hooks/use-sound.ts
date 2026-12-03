import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { AudioApp, AudioState } from '../lib/sound'

// Tela "Som": o host lê dispositivos e apps só enquanto ela está aberta
export function useSound() {
  const [state, setState] = useState<AudioState | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'audio') setState(message)
      }),
    [],
  )
  useEffect(() => {
    send({ type: 'audioWatch', on: true })
    return () => send({ type: 'audioWatch', on: false })
  }, [])

  // Mudanças otimistas: a interface responde na hora; a próxima leitura do host confirma
  const setDefault = useCallback((id: string, input: boolean) => {
    setState((s) => {
      if (!s) return s
      const pick = (list: AudioState['outputs']) => list.map((d) => ({ ...d, default: d.id === id }))
      return input ? { ...s, inputs: pick(s.inputs) } : { ...s, outputs: pick(s.outputs) }
    })
    send({ type: 'audioDefault', id })
  }, [])

  const setApp = useCallback((pid: number, change: Partial<Pick<AudioApp, 'volume' | 'muted'>>) => {
    setState((s) => (s ? { ...s, apps: s.apps.map((a) => (a.pid === pid ? { ...a, ...change } : a)) } : s))
    send({ type: 'audioApp', pid, ...change })
  }, [])

  const setMicMute = useCallback((on: boolean) => {
    setState((s) => (s?.mic ? { ...s, mic: { ...s.mic, muted: on } } : s))
    send({ type: 'micMute', on })
  }, [])

  return { state, setDefault, setApp, setMicMute }
}
