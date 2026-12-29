import { useSyncExternalStore } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { NO_DESKTOPS, normalizeDesktops, type DesktopDir, type DesktopState } from '../lib/virtual-desktops'
import { useCan } from './use-capabilities'

// Área de trabalho virtual atual (virtual-desktops.ps1): o último estado que o host mandou fica aqui (fora do React) para o dock, o painel e o notch
// fechado mostrarem na hora, mesmo abertos depois da mensagem. O número é sempre o do host: a interface nunca adianta a mudança.
let state: DesktopState = NO_DESKTOPS
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'virtualDesktops') return
  const next = normalizeDesktops(message)
  if (next.index === state.index && next.count === state.count && next.name === state.name && next.blocked === state.blocked) return
  state = next
  listeners.forEach((listener) => listener())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** A área de trabalho de agora; sem a capacidade virtualDesktops (host antigo, Linux, celular) devolve "sem controle" */
export function useVirtualDesktops(): DesktopState {
  const snapshot = useSyncExternalStore(subscribe, () => state)
  return useCan('virtualDesktops') ? snapshot : NO_DESKTOPS
}

/** Pede ao host um passo para a área anterior ou a próxima (ele confere bloqueio e ponta; se trocou, chega virtualDesktops) */
export function stepDesktop(dir: DesktopDir) {
  send({ type: 'virtualDesktopStep', dir })
}
