import { createContext, useContext } from 'react'
import type { Mood } from './moods'
import { parseSkin, REFERENCE_ANCHORS, type NekoAccessory, type NekoSkin, type SkinFace } from './neko-skin'
import { importAccessories, NEKO_ACCESSORIES, packErrorText } from './neko-accessories'
import type { RawNekoPackError, RawNekoPackFile } from '../contracts/files'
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

// ---------- Pacotes importados (pasta neko/ da pasta de dados; o host manda a mensagem nekoSkins) ----------

/** Bichos da pasta neko/ que passam no parseSkin. id de embutido ou repetido fica de fora, com aviso (vale o embutido ou o primeiro arquivo) */
export function importSkins(files: RawNekoPackFile[], builtin: NekoSkin[] = BUILTIN_SKINS): { skins: NekoSkin[]; errors: RawNekoPackError[] } {
  const skins: NekoSkin[] = []
  const errors: RawNekoPackError[] = []
  const from = new Map<string, string>()
  for (const { file, data } of files) {
    const { skin, errors: problems } = parseSkin(data)
    if (!skin) { errors.push({ file, message: packErrorText('bicho', problems) }); continue }
    if (builtin.some((s) => s.id === skin.id)) { errors.push({ file, message: `id "${skin.id}" é de um bicho que já vem no notch: vale o de fábrica` }); continue }
    const first = from.get(skin.id)
    if (first) { errors.push({ file, message: `id "${skin.id}" repetido (já veio de ${first}): vale o primeiro` }); continue }
    from.set(skin.id, file)
    skins.push(skin)
  }
  return { skins, errors }
}

/** Catálogo do seletor: embutidos e depois os importados, com os ids importados marcados e os avisos da pasta */
export interface NekoCatalog {
  skins: NekoSkin[]
  accessories: NekoAccessory[]
  importedSkins: ReadonlySet<string>
  importedAccessories: ReadonlySet<string>
  errors: RawNekoPackError[]
  /** o host respondeu nekoSkins (host antigo ou navegador: false, sem os botões da pasta) */
  loaded: boolean
}

export const BUILTIN_CATALOG: NekoCatalog = {
  skins: BUILTIN_SKINS,
  accessories: NEKO_ACCESSORIES,
  importedSkins: new Set(),
  importedAccessories: new Set(),
  errors: [],
  loaded: false,
}

/** Monta o catálogo a partir da mensagem nekoSkins do host (null = ainda não veio) */
export function buildCatalog(message: { skins: RawNekoPackFile[]; accessories: RawNekoPackFile[]; errors: RawNekoPackError[] } | null): NekoCatalog {
  if (!message) return BUILTIN_CATALOG
  // só itens com nome de arquivo (mensagem de host antigo ou estranha não quebra nada)
  const named = <T extends { file: string }>(v: unknown): T[] =>
    Array.isArray(v) ? v.filter((x): x is T => typeof x === 'object' && x !== null && typeof (x as { file?: unknown }).file === 'string') : []
  const skins = importSkins(named<RawNekoPackFile>(message.skins))
  const accessories = importAccessories(named<RawNekoPackFile>(message.accessories))
  // erros do host e da validação, na ordem do nome do arquivo
  const hostErrors = named<RawNekoPackError>(message.errors).filter((e) => typeof e.message === 'string')
  const errors = [...hostErrors, ...skins.errors, ...accessories.errors].sort((a, b) => a.file.localeCompare(b.file))
  return {
    skins: [...BUILTIN_SKINS, ...skins.skins],
    accessories: [...NEKO_ACCESSORIES, ...accessories.accessories],
    importedSkins: new Set(skins.skins.map((s) => s.id)),
    importedAccessories: new Set(accessories.accessories.map((a) => a.id)),
    errors,
    loaded: true,
  }
}

export interface NekoSkinValue {
  skin: NekoSkin
  /** enfeites escolhidos (o Mascot esconde o que um indicador cobre) */
  accessories: NekoAccessory[]
  /** bichos e enfeites que dá para escolher (embutidos + pasta neko/) */
  catalog: NekoCatalog
}

export const NekoSkinContext = createContext<NekoSkinValue>({ skin: NEKO_SKIN, accessories: [], catalog: BUILTIN_CATALOG })

export function useNekoSkin() {
  return useContext(NekoSkinContext)
}
