import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { pushNotice } from '../lib/notices'
import { VPN_NOTICE_CARD_MS, parseVpnNotice, vpnNoticeBell, vpnNoticeDetail, type VpnNotice } from '../lib/vpn'

/**
 * Aviso de VPN: o host manda `vpnNotice` quando o Modo Jogo liga com alguma VPN de cliente ligada ("o ping pode subir") ou, com `reason: 'dropped'`,
 * quando uma VPN que estava ligada caiu sem a pessoa pedir ("A VPN caiu"). Vira um cartão de 6 s e uma linha no sino (id próprio de cada motivo). O texto só leva rótulos de cliente (FortiClient, OpenVPN) e a contagem, nunca nome de perfil ou de túnel:
 * o sino grava em disco (localStorage). Mensagem sem contagem válida é ignorada
 */
export function useVpnNotice(): { notice: VpnNotice | null; dismiss: () => void } {
  const [notice, setNotice] = useState<VpnNotice | null>(null)
  const timer = useRef(0)
  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setNotice(null)
  }, [])
  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type !== 'vpnNotice') return
      const next = parseVpnNotice(message)
      if (!next) return
      window.clearTimeout(timer.current)
      setNotice(next)
      timer.current = window.setTimeout(() => setNotice(null), VPN_NOTICE_CARD_MS)
      const bell = vpnNoticeBell(next)
      pushNotice({ id: bell.id, source: 'vpn', priority: 'normal', title: bell.title, text: vpnNoticeDetail(next), actions: [], at: Date.now() })
    })
    return () => {
      off()
      window.clearTimeout(timer.current)
    }
  }, [])
  return { notice, dismiss }
}
