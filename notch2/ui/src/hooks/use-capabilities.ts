import { createContext, useContext, useEffect, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { can, canAskKeys, canDockWindow, canScreenshots, canVolumeStep, DEFAULT_CAPABILITIES, type Capabilities, type Capability } from '../lib/capabilities'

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

/** Sistema do host (lê o contexto) */
export function usePlatform(): Capabilities['platform'] {
  return useContext(CapabilitiesContext).platform
}

/** Nome das configurações do sistema para textos: "do Windows" ou "do sistema" */
export function useSystemName(): string {
  return usePlatform() === 'windows' ? 'do Windows' : 'do sistema'
}

/** Este recurso existe neste host? (lê o contexto) */
export function useCan(capability: Capability): boolean {
  return can(useContext(CapabilitiesContext), capability)
}

/** O host registra os atalhos do cartão do Claude? (chave ausente = não) */
export function useAskKeysCap(): boolean {
  return canAskKeys(useContext(CapabilitiesContext))
}

/** O host soma passos ao volume (roda do mouse em cima do notch)? (chave ausente = não) */
export function useVolumeStepCap(): boolean {
  return canVolumeStep(useContext(CapabilitiesContext))
}

/** O host vigia a pasta de prints (print vira cartão)? (chave ausente = não) */
export function useScreenshotsCap(): boolean {
  return canScreenshots(useContext(CapabilitiesContext))
}

/** O host sabe abrir a segunda janela do modo "Os dois"? (chave ausente = não) */
export function useDockWindow(): boolean {
  return canDockWindow(useContext(CapabilitiesContext))
}
