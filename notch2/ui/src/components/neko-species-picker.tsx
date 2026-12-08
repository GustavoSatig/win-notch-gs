import { Cat } from 'lucide-react'
import { Field, Segmented } from './settings-parts'
import type { Mood } from '../lib/moods'
import { BUILTIN_SKINS } from '../lib/neko-skins'

interface NekoSpeciesPickerProps {
  /** id do bicho escolhido (desconhecido = Neko) */
  value: string
  /** humor mostrado nas prévias */
  mood: Mood
  onChange: (id: string) => void
}

// Escolha do bicho (Ajustes › Neko › Aparência): só aparece com mais de um bicho no catálogo
export function NekoSpeciesPicker({ value, onChange }: NekoSpeciesPickerProps) {
  if (BUILTIN_SKINS.length < 2) return null
  const current = BUILTIN_SKINS.some((s) => s.id === value) ? value : BUILTIN_SKINS[0].id
  return (
    <Field icon={<Cat size={15} />} label="Bicho" settingId="neko.species">
      <Segmented options={BUILTIN_SKINS.map((s) => ({ id: s.id, label: s.name }))} value={current} onChange={onChange} />
    </Field>
  )
}
