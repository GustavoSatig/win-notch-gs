import { Crown, Glasses, Ribbon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Field } from './settings-parts'
import { NekoShapes } from './neko-shapes'
import { ACCESSORY_SLOTS, NEKO_ACCESSORIES, shapesBox, type AccessoryChoice } from '../lib/neko-accessories'
import type { AccessorySlot, NekoAccessory } from '../lib/neko-skin'
import { useMoodStyle } from '../lib/neko-style'

const SLOT_LABEL: Record<AccessorySlot, { label: string; icon: ReactNode }> = {
  head: { label: 'Cabeça', icon: <Crown size={15} /> },
  face: { label: 'Rosto', icon: <Glasses size={15} /> },
  neck: { label: 'Pescoço', icon: <Ribbon size={15} /> },
}

const THUMB = { w: 20, h: 16 }

// Miniatura do enfeite sozinho no chip (recortada na caixa das formas; o token mood vai na cor do De boa)
function AccessoryThumb({ accessory, color }: { accessory: NekoAccessory; color: string }) {
  const [x0, y0, x1, y1] = shapesBox(accessory.shapes)
  // caixa 5:4 (20x16 px) em volta das formas: enfeite largo (cachecol, boné) não fica fininho
  const h = Math.max(y1 - y0, (x1 - x0) * THUMB.h / THUMB.w) + 1
  const w = h * THUMB.w / THUMB.h
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  return (
    <svg viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`} width={THUMB.w} height={THUMB.h} aria-hidden className="shrink-0">
      <NekoShapes shapes={accessory.shapes} color={color} bodyFill={color} />
    </svg>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-6.5 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold transition ${
        on ? 'bg-white/[0.16] text-white' : 'bg-white/[0.05] text-white/50 hover:bg-white/[0.09] hover:text-white/85'
      }`}
    >
      {children}
    </button>
  )
}

// Enfeites por encaixe (Ajustes › Neko › Aparência): uma linha por encaixe com chips, "Nenhum" primeiro; some com o catálogo vazio
export function NekoAccessoryPicker({ value, onChange }: { value: AccessoryChoice; onChange: (next: AccessoryChoice) => void }) {
  const { color } = useMoodStyle('idle')
  if (!NEKO_ACCESSORIES.length) return null
  return (
    <div data-setting="neko.accessories" className="flex flex-col gap-1.5">
      {ACCESSORY_SLOTS.map((slot) => {
        const options = NEKO_ACCESSORIES.filter((a) => a.slot === slot)
        // escolha que não existe mais no catálogo conta como "Nenhum"
        const current = options.some((a) => a.id === value[slot]) ? value[slot] : null
        const pick = (id: string | null) => onChange({ ...value, [slot]: id })
        return (
          <Field key={slot} icon={SLOT_LABEL[slot].icon} label={SLOT_LABEL[slot].label}>
            <div role="group" aria-label={SLOT_LABEL[slot].label} className="flex flex-wrap gap-1">
              <Chip on={current === null} onClick={() => pick(null)}>Nenhum</Chip>
              {options.map((a) => (
                <Chip key={a.id} on={current === a.id} onClick={() => pick(a.id)}>
                  <AccessoryThumb accessory={a} color={color} />
                  {a.name}
                </Chip>
              ))}
            </div>
          </Field>
        )
      })}
      <p className="pl-[38px] text-[11px] leading-snug text-white/45">Com o Claude trabalhando, os óculos de trabalho e o fone ficam no lugar do enfeite do rosto e da cabeça.</p>
    </div>
  )
}
