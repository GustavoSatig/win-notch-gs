import { useState } from 'react'
import { Check, RotateCcw, Sparkles } from 'lucide-react'
import { Neko } from './neko'
import { OptionRow, Switch } from './option-row'
import { Segmented, type SettingsPageProps } from './settings-parts'
import { MOODS, MOOD_ORDER, type Mood } from '../lib/moods'
import { NO_LOOK } from '../lib/neko'
import { DEFAULT_NEKO, NEKO_SWATCHES, resolveMoodStyle } from '../lib/neko-style'
import type { NekoMoodSettings } from '../lib/settings'

type GlowChoice = 'general' | 'on' | 'off'

const GLOW_OPTIONS: { id: GlowChoice; label: string }[] = [
  { id: 'general', label: 'Geral' },
  { id: 'on', label: 'Ligado' },
  { id: 'off', label: 'Desligado' },
]

const toChoice = (glow: boolean | null): GlowChoice => (glow === null ? 'general' : glow ? 'on' : 'off')
const fromChoice = (choice: GlowChoice): boolean | null => (choice === 'general' ? null : choice === 'on')

// Ajustes › Neko: brilho geral, lista de humores à esquerda e editor do humor escolhido à direita
export function SettingsNeko({ settings, onChange }: SettingsPageProps) {
  const [selected, setSelected] = useState<Mood>('working')
  const neko = settings.neko
  const current = neko.moods[selected]
  const style = resolveMoodStyle(selected, neko)

  const save = (next: typeof neko) => onChange({ ...settings, neko: next })
  const patchMood = (mood: Mood, patch: Partial<NekoMoodSettings>) =>
    save({ ...neko, moods: { ...neko.moods, [mood]: { ...neko.moods[mood], ...patch } } })

  const isBase = selected === 'idle'
  const changed = neko.glow !== DEFAULT_NEKO.glow || MOOD_ORDER.some((m) => {
    const x = neko.moods[m]
    return !x.on || x.color !== null || x.glow !== null
  })

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 py-2.5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <OptionRow
            compact
            icon={<Sparkles size={15} />}
            label="Brilho em volta do notch"
            settingId="neko.glow"
            detail="Liga ou desliga o brilho na cor do humor (cada humor pode ter o seu)"
            on={neko.glow}
            disabled={false}
            onToggle={() => save({ ...neko, glow: !neko.glow })}
          />
        </div>
        <button
          type="button"
          disabled={!changed}
          onClick={() => save(DEFAULT_NEKO)}
          data-setting="neko.reset"
          className="mr-1.5 flex h-6.5 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[11.5px] font-semibold text-white/75 transition enabled:hover:bg-white/[0.14] disabled:opacity-40"
        >
          <RotateCcw size={12} />
          Restaurar tudo
        </button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[280px_1fr] gap-3">
        {/* lista de humores */}
        <div data-setting="neko.moods" className="flex min-h-0 flex-col justify-between rounded-xl bg-white/[0.03] p-1">
          {MOOD_ORDER.map((id) => {
            const m = neko.moods[id]
            const s = resolveMoodStyle(id, neko)
            const base = id === 'idle'
            return (
              <div
                key={id}
                role="button"
                tabIndex={0}
                onClick={() => setSelected(id)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setSelected(id)}
                className={`flex cursor-pointer items-center gap-2 h-[22px] rounded-lg px-2 transition ${selected === id ? 'bg-white/[0.12]' : 'hover:bg-white/[0.05]'}`}
              >
                <span className={m.on ? '' : 'opacity-40'}>
                  <Neko mood={id} look={NO_LOOK} size={18} animated={false} title="" />
                </span>
                <span className={`min-w-0 flex-1 truncate text-[12.5px] font-medium ${m.on ? 'text-white/90' : 'text-white/40'}`}>{MOODS[id].label}</span>
                <span className="size-2 shrink-0 rounded-full" style={{ background: s.color, opacity: m.on ? 1 : 0.35 }} />
                <button
                  type="button"
                  role="switch"
                  aria-checked={m.on}
                  disabled={base}
                  title={base ? 'Humor base: não desliga' : undefined}
                  onClick={(e) => {
                    e.stopPropagation()
                    patchMood(id, { on: !m.on })
                  }}
                  className="flex shrink-0 disabled:opacity-45"
                >
                  <Switch on={m.on} />
                </button>
              </div>
            )
          })}
        </div>

        {/* editor do humor escolhido */}
        <div className="flex min-h-0 min-w-0 flex-col justify-between pr-1.5">
          <div className="flex items-center gap-3">
            <Neko mood={selected} look={NO_LOOK} size={56} title="" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-white">{MOODS[selected].label}</p>
              <p className="text-[10.5px] text-white/40">{isBase ? 'Humor base: nunca desliga' : current.on ? 'Ligado' : 'Desligado: o Neko pula esse humor'}</p>
            </div>
            <span className="flex-1" />
            {/* mini-pílula: o notch fechado com a cor e o brilho escolhidos */}
            <div
              className="flex h-7 items-center gap-2 rounded-full bg-black px-3"
              style={{
                boxShadow: `0 0 0 1px ${style.color}, ${style.glow ? `0 4px 14px -4px ${style.color}` : 'none'}`,
              }}
            >
              <span className="size-2 rounded-full" style={{ background: style.color }} />
              <span className="text-[11px] font-semibold text-white/80">14:48</span>
            </div>
          </div>

          <div data-setting="neko.color" className="flex items-center gap-2">
            <p className="w-[44px] shrink-0 text-[11.5px] font-semibold text-white/60">Cor</p>
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              {NEKO_SWATCHES.map((c) => {
                const active = style.color.toLowerCase() === c.color.toLowerCase()
                return (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    aria-label={c.label}
                    aria-pressed={active}
                    onClick={() => patchMood(selected, { color: c.color === MOODS[selected].color ? null : c.color })}
                    className={`grid size-5 place-items-center rounded-full transition hover:scale-110 ${active ? 'ring-2 ring-white/80 ring-offset-1 ring-offset-black' : ''}`}
                    style={{ background: c.color }}
                  >
                    {active && <Check size={12} strokeWidth={3} className="text-black/70" />}
                  </button>
                )
              })}
              <button
                type="button"
                disabled={current.color === null}
                onClick={() => patchMood(selected, { color: null })}
                className="ml-1 h-5 rounded-full bg-white/[0.07] px-2 text-[11px] font-semibold text-white/70 transition enabled:hover:bg-white/[0.14] disabled:opacity-40"
              >
                Padrão
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <p className="w-[44px] shrink-0 text-[11.5px] font-semibold text-white/60">Brilho</p>
            <div className="w-[260px]">
              <Segmented options={GLOW_OPTIONS} value={toChoice(current.glow)} onChange={(c) => patchMood(selected, { glow: fromChoice(c) })} />
            </div>
          </div>

          {!neko.moods.waiting.on && (
            <p className="text-[10.5px] leading-snug text-amber-300/80">Com o Curioso desligado, o Neko não muda de cara quando o Claude pede permissão. O aviso em si continua aparecendo.</p>
          )}

        </div>
      </div>
    </section>
  )
}
