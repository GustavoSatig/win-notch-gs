import type { AccessorySlot, NekoAccessory } from './neko-skin'

// Enfeites do Neko (chapéu, óculos escuros, laço...): um por encaixe, escolhidos nos Ajustes › Neko › Aparência.
// Os indicadores (óculos de trabalho, fone) continuam automáticos e vencem o enfeite do mesmo lugar.

export const ACCESSORY_SLOTS: AccessorySlot[] = ['head', 'face', 'neck']

/** Catálogo de enfeites embutidos (um objeto por enfeite, no formato de lib/neko-skin.ts) */
export const NEKO_ACCESSORIES: NekoAccessory[] = []

/** Escolha de enfeite por encaixe (null = nenhum) */
export type AccessoryChoice = Record<AccessorySlot, string | null>

export const NO_ACCESSORIES: AccessoryChoice = { head: null, face: null, neck: null }

/** Enfeites escolhidos que existem no catálogo e são do encaixe certo, na ordem cabeça, rosto, pescoço */
export function resolveAccessories(choice: AccessoryChoice, list: NekoAccessory[] = NEKO_ACCESSORIES): NekoAccessory[] {
  const out: NekoAccessory[] = []
  for (const slot of ACCESSORY_SLOTS) {
    const id = choice[slot]
    const found = id ? list.find((a) => a.id === id && a.slot === slot) : undefined
    if (found) out.push(found)
  }
  return out
}

/** O indicador vence: com os óculos de trabalho o enfeite do rosto some; com o fone, o da cabeça */
export function visibleAccessories(accessories: NekoAccessory[], look: { glasses: boolean; headphones: boolean }): NekoAccessory[] {
  return accessories.filter((a) => !(a.slot === 'face' && look.glasses) && !(a.slot === 'head' && look.headphones))
}
