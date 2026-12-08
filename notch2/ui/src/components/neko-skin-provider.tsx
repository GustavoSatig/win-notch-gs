import { useMemo, type ReactNode } from 'react'
import { NekoSkinContext, resolveSkin } from '../lib/neko-skins'
import { resolveAccessories } from '../lib/neko-accessories'
import type { NekoSettings } from '../lib/settings'

// Bicho e enfeites escolhidos nos Ajustes para todo Neko desenhado dentro (fechado, dock, painel, Ajustes)
export function NekoSkinProvider({ neko, children }: { neko: NekoSettings; children: ReactNode }) {
  const { species, accessories } = neko
  const value = useMemo(() => ({ skin: resolveSkin(species), accessories: resolveAccessories(accessories) }), [species, accessories])
  return <NekoSkinContext.Provider value={value}>{children}</NekoSkinContext.Provider>
}
