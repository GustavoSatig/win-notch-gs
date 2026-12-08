import { Crown, Glasses, Ribbon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Field, Segmented } from './settings-parts'
import { ACCESSORY_SLOTS, NEKO_ACCESSORIES, type AccessoryChoice } from '../lib/neko-accessories'
import type { AccessorySlot } from '../lib/neko-skin'

const SLOT_LABEL: Record<AccessorySlot, { label: string; icon: ReactNode }> = {
  head: { label: 'Cabeça', icon: <Crown size={15} /> },
  face: { label: 'Rosto', icon: <Glasses size={15} /> },
  neck: { label: 'Pescoço', icon: <Ribbon size={15} /> },
}
const NONE = '' // "Nenhum" no seletor

// Enfeites por encaixe (Ajustes › Neko › Aparência): "Nenhum" primeiro; só aparece com o catálogo preenchido
export function NekoAccessoryPicker({ value, onChange }: { value: AccessoryChoice; onChange: (next: AccessoryChoice) => void }) {
  if (!NEKO_ACCESSORIES.length) return null
  return (
    <div data-setting="neko.accessories" className="flex flex-col gap-1.5">
      {ACCESSORY_SLOTS.map((slot) => {
        const options = [{ id: NONE, label: 'Nenhum' }, ...NEKO_ACCESSORIES.filter((a) => a.slot === slot).map((a) => ({ id: a.id, label: a.name }))]
        const current = options.some((o) => o.id === value[slot]) ? (value[slot] as string) : NONE
        return (
          <Field key={slot} icon={SLOT_LABEL[slot].icon} label={SLOT_LABEL[slot].label}>
            <Segmented options={options} value={current} onChange={(id) => onChange({ ...value, [slot]: id || null })} />
          </Field>
        )
      })}
    </div>
  )
}
