import { createContext, useContext, useMemo } from 'react'
import { ALL_MODULES_ON, activeModules, type ActiveModules } from '../lib/modules'
import type { Capabilities } from '../lib/capabilities'
import type { ModuleId, ModuleSettings } from '../lib/settings'

// Módulos ligados (ajuste ligado e capacidade disponível); a interface esconde o que está desligado
export const ModulesContext = createContext<ActiveModules>(ALL_MODULES_ON)

/** Calcula os módulos ativos (usar uma vez, no topo do notch) */
export function useActiveModules(modules: ModuleSettings, capabilities: Capabilities): ActiveModules {
  return useMemo(() => activeModules(modules, capabilities), [modules, capabilities])
}

/** Este módulo está ligado? (lê o contexto) */
export function useModule(id: ModuleId): boolean {
  return useContext(ModulesContext)[id]
}
