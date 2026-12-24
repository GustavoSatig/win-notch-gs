import { useSyncExternalStore } from 'react'
import { onHostMessage } from '../lib/bridge'
import { NO_LINUX_DESKTOP, normalizeLinuxDesktop, type LinuxDesktop } from '../lib/linux-desktop'

// Guardado aqui, fora da tela: o host manda ao iniciar e quando muda, quase sempre com os Ajustes fechados
let desktop: LinuxDesktop = NO_LINUX_DESKTOP
const listeners = new Set<() => void>()

onHostMessage((message) => {
  if (message.type !== 'linuxDesktop') return
  desktop = normalizeLinuxDesktop(message)
  listeners.forEach((l) => l())
})

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Outro dock aberto e limites do desktop (vazio no Windows e em host antigo) */
export function useLinuxDesktop(): LinuxDesktop {
  return useSyncExternalStore(subscribe, () => desktop)
}
