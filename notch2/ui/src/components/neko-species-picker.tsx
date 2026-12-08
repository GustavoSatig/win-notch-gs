import { useRef, type KeyboardEvent } from 'react'
import { Mascot } from './mascot'
import type { Mood } from '../lib/moods'
import { useMoodStyle } from '../lib/neko-style'
import { BUILTIN_SKINS, NekoSkinContext, useNekoSkin } from '../lib/neko-skins'
import type { NekoSkin } from '../lib/neko-skin'

interface NekoSpeciesPickerProps {
  /** id do bicho escolhido (desconhecido = Neko) */
  value: string
  /** humor mostrado nas prévias */
  mood: Mood
  onChange: (id: string) => void
}

// Teclas que andam na grade (cartões numa linha só: esquerda/cima volta, direita/baixo avança)
const STEP: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }

// Escolha do bicho (Ajustes › Neko › Aparência): grade de cartões, o cartão inteiro escolhe.
// Cada cartão mostra o bicho em 34 px no humor escolhido, o nome e a prévia em 24 px "como fica fechado".
// Setas e Home/End andam entre os cartões (e já escolhem); Esc não é tratado aqui: segue para o notch, que recolhe o painel.
// Só aparece com mais de um bicho no catálogo
export function NekoSpeciesPicker({ value, mood, onChange }: NekoSpeciesPickerProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  if (BUILTIN_SKINS.length < 2) return null
  const current = BUILTIN_SKINS.some((s) => s.id === value) ? value : BUILTIN_SKINS[0].id
  const index = BUILTIN_SKINS.findIndex((s) => s.id === current)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = BUILTIN_SKINS.length - 1
    const next = event.key in STEP ? Math.min(last, Math.max(0, index + STEP[event.key])) : event.key === 'Home' ? 0 : event.key === 'End' ? last : null
    if (next === null) return
    event.preventDefault()
    if (next !== index) onChange(BUILTIN_SKINS[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label="Bicho"
      data-setting="neko.species"
      onKeyDown={onKeyDown}
      className="grid shrink-0 gap-1 rounded-xl bg-white/[0.03] p-1"
      style={{ gridTemplateColumns: `repeat(${BUILTIN_SKINS.length}, minmax(0, 1fr))` }}
    >
      {BUILTIN_SKINS.map((skin, i) => (
        <SpeciesCard
          key={skin.id}
          skin={skin}
          mood={mood}
          checked={skin.id === current}
          onPick={() => onChange(skin.id)}
          buttonRef={(el) => { refs.current[i] = el }}
        />
      ))}
    </div>
  )
}

interface SpeciesCardProps {
  skin: NekoSkin
  mood: Mood
  checked: boolean
  onPick: () => void
  buttonRef: (el: HTMLButtonElement | null) => void
}

// Um cartão: o bicho desenhado com os enfeites escolhidos (o contexto troca só o bicho)
function SpeciesCard({ skin, mood, checked, onPick, buttonRef }: SpeciesCardProps) {
  const { accessories } = useNekoSkin()
  const style = useMoodStyle(mood)
  return (
    <NekoSkinContext.Provider value={{ skin, accessories }}>
      <button
        ref={buttonRef}
        type="button"
        role="radio"
        aria-checked={checked}
        aria-label={skin.name}
        title={skin.name}
        tabIndex={checked ? 0 : -1}
        onClick={onPick}
        className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-1 pt-1 pb-0.5 transition ${checked ? 'bg-white/[0.14] ring-1 ring-white/25' : 'hover:bg-white/[0.06]'}`}
      >
        <span className="flex items-center gap-2">
          <Mascot mood={mood} size={34} animated={false} className="block shrink-0" />
          {/* como fica no notch fechado: pílula preta com o contorno na cor do humor e o bicho em 24 px */}
          <span
            className="flex h-[26px] shrink-0 items-center rounded-full bg-black px-1.5"
            style={{ boxShadow: `0 0 0 1px ${style.color}${style.glow ? `, 0 3px 10px -4px ${style.color}` : ''}` }}
          >
            <Mascot mood={mood} size={24} animated={false} className="block" />
          </span>
        </span>
        <span className={`max-w-full truncate text-[11.5px] font-semibold ${checked ? 'text-white' : 'text-white/70'}`}>{skin.name}</span>
      </button>
    </NekoSkinContext.Provider>
  )
}
