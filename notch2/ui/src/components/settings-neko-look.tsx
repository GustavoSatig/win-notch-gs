import { RotateCcw, Sparkles } from 'lucide-react'
import { Neko } from './neko'
import { NekoAccessoryPicker } from './neko-accessory-picker'
import { NekoGesturesDemo } from './neko-gestures-demo'
import { NekoSpeciesPicker } from './neko-species-picker'
import { Field, type SettingsPageProps } from './settings-parts'
import { MOODS, type Mood } from '../lib/moods'
import { NO_LOOK } from '../lib/neko'
import { NEKO_ACCESSORIES } from '../lib/neko-accessories'
import { BUILTIN_SKINS, useNekoSkin } from '../lib/neko-skins'
import { DEFAULT_NEKO } from '../lib/neko-style'
import type { NekoGestures } from '../lib/settings'

const GESTURES: { id: NekoGestures; label: string }[] = [
  { id: 'none', label: 'Nenhum' },
  { id: 'events', label: 'Só nos eventos' },
  { id: 'all', label: 'Também de vez em quando' },
]

// Ajustes › Neko › Aparência: bicho, enfeites e gestos ("Padrão" volta só estes três; humores e brilho ficam)

const isDefaultLook = (neko: SettingsPageProps['settings']['neko']) =>
  neko.species === DEFAULT_NEKO.species &&
  neko.gestures === DEFAULT_NEKO.gestures &&
  neko.accessories.head === null && neko.accessories.face === null && neko.accessories.neck === null

/** Botão "Padrão" da aba Aparência (no cabeçalho da página) */
export function NekoLookReset({ settings, onChange }: SettingsPageProps) {
  const neko = settings.neko
  return (
    <button
      type="button"
      disabled={isDefaultLook(neko)}
      onClick={() => onChange({ ...settings, neko: { ...neko, species: DEFAULT_NEKO.species, accessories: DEFAULT_NEKO.accessories, gestures: DEFAULT_NEKO.gestures } })}
      data-setting="neko.reset"
      className="mr-1.5 flex h-6.5 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[11.5px] font-semibold text-white/75 transition enabled:hover:bg-white/[0.14] disabled:opacity-40"
    >
      <RotateCcw size={12} />
      Padrão
    </button>
  )
}

/** Prévia do bicho no humor escolhido (fica na linha das abas, para os seletores de baixo caberem sem rolar) */
export function NekoLookPreview({ mood }: { mood: Mood }) {
  const { skin } = useNekoSkin()
  return (
    <div className="flex min-w-0 items-center gap-2 px-1">
      <Neko mood={mood} look={NO_LOOK} size={26} title="" />
      <p className="min-w-0 truncate text-[11.5px] text-white/50">
        <span className="font-semibold text-white">{skin.name}</span> · {MOODS[mood].label} · como aparece no notch
      </p>
    </div>
  )
}

/** Corpo da aba Aparência: os seletores de bicho, enfeites e gestos */
export function SettingsNekoLook({ settings, onChange, mood }: SettingsPageProps & { mood: Mood }) {
  const neko = settings.neko
  const save = (patch: Partial<typeof neko>) => onChange({ ...settings, neko: { ...neko, ...patch } })
  const onlyNeko = BUILTIN_SKINS.length < 2 && !NEKO_ACCESSORIES.length

  return (
    <div className="notch-scroll flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto px-1.5">
      <NekoSpeciesPicker value={neko.species} mood={mood} onChange={(species) => save({ species })} />
      <NekoAccessoryPicker value={neko.accessories} onChange={(accessories) => save({ accessories })} />
      {/* gestos: chips de largura livre como os dos enfeites (o "Também de vez em quando" não cabe num terço); ao lado, o "Ver os gestos" */}
      <Field icon={<Sparkles size={15} />} label="Gestos" settingId="neko.gestures">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <div role="group" aria-label="Gestos" className="flex flex-wrap gap-1">
            {GESTURES.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={neko.gestures === g.id}
                onClick={() => save({ gestures: g.id })}
                className={`flex h-6.5 items-center rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap transition ${
                  neko.gestures === g.id ? 'bg-white/[0.16] text-white' : 'bg-white/[0.05] text-white/50 hover:bg-white/[0.09] hover:text-white/85'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <NekoGesturesDemo mood={mood} />
        </div>
      </Field>
      {onlyNeko && <p className="text-[11px] leading-snug text-white/45">Outros bichos e enfeites chegam numa próxima versão. Os óculos, o fone e o mouse continuam aparecendo sozinhos quando o Claude está trabalhando.</p>}
    </div>
  )
}
