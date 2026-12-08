import { createContext, useContext } from 'react'
import type { Mood } from './moods'
import { REFERENCE_ANCHORS, type NekoAccessory, type NekoSkin, type SkinFace } from './neko-skin'
import { NEKO_SKIN } from './neko-skins/neko'
import { RAPOSA_SKIN } from './neko-skins/raposa'
import { PANDA_SKIN } from './neko-skins/panda'
import { ROBO_SKIN } from './neko-skins/robo'
import { NEKO_RETRO_SKIN } from './neko-skins/neko-retro'

// Bichos embutidos do Neko e o contexto com o bicho e os enfeites escolhidos (components/neko-skin-provider.tsx dá o valor)

export const DEFAULT_SKIN_ID = 'neko'

/** Um bicho por linha (cada um em lib/neko-skins/<id>.ts) */
export const BUILTIN_SKINS: NekoSkin[] = [
  NEKO_SKIN,
  RAPOSA_SKIN,
  PANDA_SKIN,
  ROBO_SKIN,
  NEKO_RETRO_SKIN,
]

/** Bicho pelo id: embutido primeiro, depois importado; desconhecido = Neko */
export function resolveSkin(id: string | null | undefined, imported: NekoSkin[] = []): NekoSkin {
  return BUILTIN_SKINS.find((s) => s.id === id) ?? imported.find((s) => s.id === id) ?? NEKO_SKIN
}

/** Rosto do humor: o do bicho ou, se ele não tiver, o do Neko levado até os olhos do bicho (offset) */
export function faceFor(skin: NekoSkin, mood: Mood): { face: SkinFace; offset: [number, number] } {
  const own = skin.faces?.[mood]
  if (own) return { face: own, offset: [0, 0] }
  const face = NEKO_SKIN.faces?.[mood] ?? { eyes: [] }
  return { face, offset: [skin.anchors.eyes[0] - REFERENCE_ANCHORS.eyes[0], skin.anchors.eyes[1] - REFERENCE_ANCHORS.eyes[1]] }
}

export interface NekoSkinValue {
  skin: NekoSkin
  /** enfeites escolhidos (o Mascot esconde o que um indicador cobre) */
  accessories: NekoAccessory[]
}

export const NekoSkinContext = createContext<NekoSkinValue>({ skin: NEKO_SKIN, accessories: [] })

export function useNekoSkin() {
  return useContext(NekoSkinContext)
}
