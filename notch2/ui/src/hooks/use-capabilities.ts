import { createContext, useContext, useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { can, DEFAULT_CAPABILITIES, type Capabilities, type Capability } from '../lib/capabilities'

// O que o host sabe fazer: ele manda ao iniciar. Sem a mensagem (host antigo) vale tudo
export const CapabilitiesContext = createContext<Capabilities>(DEFAULT_CAPABILITIES)

/** Assina a mensagem do host (usar uma vez, no topo do notch) */
export function useCapabilities(): Capabilities {
  const [capabilities, setCapabilities] = useState<Capabilities>(DEFAULT_CAPABILITIES)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'capabilities') {
          setCapabilities({ platform: message.platform, shell: message.shell, hostVersion: message.hostVersion, caps: message.caps ?? {} })
        }
      }),
    [],
  )
  return capabilities
}

/** Este recurso existe neste host? (lê o contexto) */
export function useCan(capability: Capability): boolean {
  return can(useContext(CapabilitiesContext), capability)
}
