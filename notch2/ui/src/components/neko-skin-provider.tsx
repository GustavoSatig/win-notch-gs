import { useMemo, type ReactNode } from 'react'
import { NekoSkinContext, resolveSkin } from '../lib/neko-skins'
import { resolveAccessories } from '../lib/neko-accessories'
import type { NekoSettings } from '../lib/settings'
import { useNekoSkins } from '../hooks/use-neko-skins'

// Bicho e enfeites escolhidos nos Ajustes para todo Neko desenhado dentro (fechado, dock, painel, Ajustes),
// procurados nos embutidos e nos importados da pasta neko/ (escolha que sumiu da pasta volta ao Neko / a nenhum enfeite)
export function NekoSkinProvider({ neko, children }: { neko: NekoSettings; children: ReactNode }) {
  const { species, accessories } = neko
  const catalog = useNekoSkins()
  const value = useMemo(
    () => ({ skin: resolveSkin(species, catalog.skins), accessories: resolveAccessories(accessories, catalog.accessories), catalog }),
    [species, accessories, catalog],
  )
  return <NekoSkinContext.Provider value={value}>{children}</NekoSkinContext.Provider>
}
