import { Crown, FolderOpen, Glasses, RefreshCw, Ribbon, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Field } from './settings-parts'
import { NekoShapes } from './neko-shapes'
import { ACCESSORY_SLOTS, shapesBox, type AccessoryChoice } from '../lib/neko-accessories'
import { useNekoSkin, type NekoCatalog } from '../lib/neko-skins'
import { openNekoSkinsFolder, reloadNekoSkins } from '../hooks/use-neko-skins'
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

// Etiqueta dos bichos e enfeites que vieram da pasta neko/
function ImportedTag() {
  return <span className="rounded bg-sky-400/15 px-1 text-[9.5px] leading-[14px] font-semibold text-sky-200/90">Importado</span>
}

// Pacotes da pasta neko/ (bichos e enfeites): abrir a pasta, reler e os avisos de cada arquivo recusado.
// Só com um host que lê a pasta (respondeu nekoSkins); o texto dos avisos é só texto (nome do arquivo e motivo)
function NekoPackBar({ catalog }: { catalog: NekoCatalog }) {
  if (!catalog.loaded) return null
  const count = catalog.importedSkins.size + catalog.importedAccessories.size
  return (
    <div className="flex flex-col gap-1 pl-[38px]">
      <div className="flex items-center gap-1.5">
        <p className="min-w-0 flex-1 text-[11px] leading-snug text-white/45">
          {count ? `${count} importado${count > 1 ? 's' : ''} da pasta neko.` : 'Bichos e enfeites de amigos: copie os .json para a pasta neko.'}
        </p>
        <button
          type="button"
          onClick={openNekoSkinsFolder}
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[11.5px] font-semibold text-white/75 transition hover:bg-white/[0.14]"
        >
          <FolderOpen size={12} />
          Abrir pasta
        </button>
        <button
          type="button"
          onClick={reloadNekoSkins}
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[11.5px] font-semibold text-white/75 transition hover:bg-white/[0.14]"
        >
          <RefreshCw size={12} />
          Recarregar
        </button>
      </div>
      {catalog.errors.length > 0 && (
        <ul aria-label="Avisos da pasta neko" className="flex max-h-[58px] flex-col gap-0.5 overflow-y-auto rounded-lg bg-amber-400/[0.06] px-2 py-1">
          {catalog.errors.map((e, i) => (
            <li key={`${e.file}-${i}`} className="flex min-w-0 items-start gap-1.5 text-[11px] leading-snug text-amber-100/80">
              <TriangleAlert size={11} className="mt-[2px] shrink-0 text-amber-300/80" />
              <span className="min-w-0 break-words"><span className="font-semibold text-amber-100">{e.file}</span>: {e.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Enfeites por encaixe (Ajustes › Neko › Aparência): uma linha por encaixe com chips, "Nenhum" primeiro, os importados por último;
// embaixo, a pasta neko/ (abrir, recarregar, avisos). Some com o catálogo vazio
export function NekoAccessoryPicker({ value, onChange }: { value: AccessoryChoice; onChange: (next: AccessoryChoice) => void }) {
  const { color } = useMoodStyle('idle')
  const { catalog } = useNekoSkin()
  if (!catalog.accessories.length) return null
  return (
    <>
    <div data-setting="neko.accessories" className="flex flex-col gap-1.5">
      {ACCESSORY_SLOTS.map((slot) => {
        const options = catalog.accessories.filter((a) => a.slot === slot)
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
                  {catalog.importedAccessories.has(a.id) && <ImportedTag />}
                </Chip>
              ))}
            </div>
          </Field>
        )
      })}
      <p className="pl-[38px] text-[11px] leading-snug text-white/45">Com o Claude trabalhando, os óculos de trabalho e o fone ficam no lugar do enfeite do rosto e da cabeça.</p>
    </div>
    <NekoPackBar catalog={catalog} />
    </>
  )
}
