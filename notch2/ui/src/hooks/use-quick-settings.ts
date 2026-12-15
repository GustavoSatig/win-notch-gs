import { useCallback, useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseQuick, withHotspot, type QuickState } from '../lib/quick-settings'

// Fileira "Conexões" (Hotspot, Tailscale, VPN): o host só lê enquanto a fileira está na tela (aba Note).
// O host ainda sabe de Modo avião e Projetar (mensagem quick e quickAction), mas a tela não tem mais esses botões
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
  const setHotspot = useCallback((on: boolean) => {
    setState((s) => s && withHotspot(s, on))
    send({ type: 'quickAction', action: 'hotspot', on })
  }, [])

  const requestPassword = useCallback(() => {
    setPassword(undefined)
    send({ type: 'hotspotPassword' })
  }, [])
  const clearPassword = useCallback(() => setPassword(undefined), [])

  return { state, password, setHotspot, requestPassword, clearPassword }
}
