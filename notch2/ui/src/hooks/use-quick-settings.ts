import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseQuick, withAirplane, withDisplayBusy, withHotspot, type DisplayMode, type QuickState } from '../lib/quick-settings'

// Fileira "Conexões" (Modo avião, Hotspot e Projetar, depois Tailscale e VPN): o host só lê enquanto a fileira está na tela (aba Controle)
export function useQuickSettings() {
  const [state, setState] = useState<QuickState | null>(null)
  /** undefined = não pedida; null = o Windows não deu a senha; texto = a senha (só enquanto a folha do hotspot está aberta) */
  const [password, setPassword] = useState<string | null | undefined>(undefined)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'quick') setState(parseQuick(message))
        else if (message.type === 'hotspotPassword') setPassword(typeof message.value === 'string' ? message.value : null)
      }),
    [],
  )
  useEffect(() => {
    send({ type: 'quickWatch', on: true })
    return () => send({ type: 'quickWatch', on: false })
  }, [])

  // Resposta na hora; o host confirma (ou desfaz) na mensagem seguinte
  const setAirplane = useCallback((on: boolean) => {
    setState((s) => s && withAirplane(s, on))
    send({ type: 'quickAction', action: 'airplane', on })
  }, [])
  const setHotspot = useCallback((on: boolean) => {
    setState((s) => s && withHotspot(s, on))
    send({ type: 'quickAction', action: 'hotspot', on })
  }, [])
  const project = useCallback((mode: DisplayMode) => {
    setState((s) => s && withDisplayBusy(s))
    send({ type: 'quickAction', action: 'display', mode })
  }, [])

  const requestPassword = useCallback(() => {
    setPassword(undefined)
    send({ type: 'hotspotPassword' })
  }, [])
  const clearPassword = useCallback(() => setPassword(undefined), [])

  return { state, password, setAirplane, setHotspot, project, requestPassword, clearPassword }
}
