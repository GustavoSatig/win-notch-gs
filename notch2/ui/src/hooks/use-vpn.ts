import { useEffect, useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { EMPTY_VPN, parseVpnMessage, type VpnInfo } from '../lib/vpn'

// Lista de VPNs que o host mandou. Fica no módulo: a pílula e a folha da aba Note mostram a mesma lista na hora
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
}

/** As VPNs da máquina e quais estão ligadas (só leitura). `enabled` = a capacidade `vpn` existe: sem ela nada é pedido ao host */
export function useVpn(enabled = true): VpnList {
  useWatch(enabled)
  const info = useSyncExternalStore(subscribe, () => current)
  return { info }
}
