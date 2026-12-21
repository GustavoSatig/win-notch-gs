import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { EMPTY_VPN, parseVpnMessage, type VpnInfo } from '../lib/vpn'

// Lista de VPNs que o host mandou. Fica no módulo: a pílula da aba Note e a tela de VPNs mostram a mesma lista na hora
let current: VpnInfo = EMPTY_VPN
let watchers = 0
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'vpn') return
  current = parseVpnMessage(message)
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Liga a leitura do host só enquanto alguma tela precisa dela (a primeira liga, a última desliga). Sem `enabled` (sem a capacidade) não assina */
function useWatch(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    if (watchers++ === 0) send({ type: 'vpnWatch', on: true })
    return () => {
      if (--watchers === 0) send({ type: 'vpnWatch', on: false })
    }
  }, [enabled])
}

export interface VpnList {
  info: VpnInfo
  /** abre o app do FortiClient (`id` = cliente com `control: 'app'` ou uma conexão dele); o host confere o id contra a última lista */
  openApp: (id: string) => void
  /** liga um perfil do OpenVPN (`id` de conexão de cliente com `control: 'toggle'`); o host abre o OpenVPN GUI e a senha é pedida na janela dele */
  connect: (id: string) => void
  /** desliga um perfil (`id` de conexão) ou todos os do cliente (`id` do cliente) */
  disconnect: (id: string) => void
  /** cancela um perfil que está conectando */
  cancel: (id: string) => void
}

/** As VPNs da máquina, as conexões de cada uma e quais estão ligadas. `enabled` = a capacidade `vpn` existe: sem ela nada é pedido ao host */
export function useVpn(enabled = true): VpnList {
  useWatch(enabled)
  const info = useSyncExternalStore(subscribe, () => current)
  const openApp = useCallback((id: string) => send({ type: 'vpnOpenApp', id }), [])
  const connect = useCallback((id: string) => send({ type: 'vpnConnect', id }), [])
  const disconnect = useCallback((id: string) => send({ type: 'vpnDisconnect', id }), [])
  const cancel = useCallback((id: string) => send({ type: 'vpnCancel', id }), [])
  return { info, openApp, connect, disconnect, cancel }
}
