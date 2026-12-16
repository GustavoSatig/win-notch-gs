import { useEffect, useState } from 'react'
import { Check, RotateCcw, Sparkles } from 'lucide-react'
import { Neko } from './neko'
import { Switch } from './option-row'
import { Segmented, type SettingsPageProps } from './settings-parts'
import { NekoLookPreview, NekoLookReset, SettingsNekoLook } from './settings-neko-look'
import { MOODS, MOOD_ORDER, type Mood } from '../lib/moods'
import { NO_LOOK } from '../lib/neko'
import { DEFAULT_NEKO, NEKO_SWATCHES, resolveMoodStyle } from '../lib/neko-style'
import type { NekoMoodSettings } from '../lib/settings'
import type { SettingId } from '../lib/settings-pages'
import { recentReveal, REVEAL_EVENT } from '../lib/reveal-setting'

type GlowChoice = 'general' | 'on' | 'off'
type NekoTab = 'moods' | 'look'

const TABS: { id: NekoTab; label: string }[] = [
  { id: 'moods', label: 'Humores' },
  { id: 'look', label: 'Aparência' },
]

const GLOW_OPTIONS: { id: GlowChoice; label: string }[] = [
  { id: 'general', label: 'Geral' },
  { id: 'on', label: 'Ligado' },
  { id: 'off', label: 'Desligado' },
]

const LOOK_IDS: readonly SettingId[] = ['neko.species', 'neko.accessories', 'neko.gestures']
const tabFor = (id: SettingId | null): NekoTab | null => (id === null ? null : LOOK_IDS.includes(id) ? 'look' : id.startsWith('neko.') ? 'moods' : null)

const toChoice = (glow: boolean | null): GlowChoice => (glow === null ? 'general' : glow ? 'on' : 'off')
const fromChoice = (choice: GlowChoice): boolean | null => (choice === 'general' ? null : choice === 'on')

// Ajustes › Neko: abas Humores (brilho geral, faixa dos humores e editor do humor escolhido) e Aparência (bicho e enfeites)
export function SettingsNeko({ settings, onChange }: SettingsPageProps) {
  const [tab, setTab] = useState<NekoTab>(() => tabFor(recentReveal()) ?? 'moods')
  // busca dos Ajustes com a página já aberta: bicho, enfeites e gestos ficam na aba Aparência
  useEffect(() => {
    const onReveal = (e: Event) => {
      const next = tabFor((e as CustomEvent<SettingId>).detail)
      if (next) setTab(next)
    }
    window.addEventListener(REVEAL_EVENT, onReveal)
    return () => window.removeEventListener(REVEAL_EVENT, onReveal)
  }, [])
  const [selected, setSelected] = useState<Mood>('working')
  const neko = settings.neko
  const current = neko.moods[selected]
  const style = resolveMoodStyle(selected, neko)

  const save = (next: typeof neko) => onChange({ ...settings, neko: next })
  const patchMood = (mood: Mood, patch: Partial<NekoMoodSettings>) =>
    save({ ...neko, moods: { ...neko.moods, [mood]: { ...neko.moods[mood], ...patch } } })

  const isBase = selected === 'idle'
  // "Restaurar humores" volta só os humores (o brilho geral fica)
  const changed = MOOD_ORDER.some((m) => {
    const x = neko.moods[m]
    return !x.on || x.color !== null || x.glow !== null
  })

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 py-2.5">
      <div className="flex items-center gap-2">
        {/* abas na altura da linha (26 px): a faixa dos humores fica no mesmo lugar de antes */}
        <div className="ml-1 flex h-6.5 w-[164px] shrink-0 gap-1 rounded-full bg-white/[0.05] p-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 rounded-full text-[12px] font-semibold transition ${tab === t.id ? 'bg-white/[0.16] text-white' : 'text-white/45 hover:text-white/80'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'look' ? (
          <>
            <NekoLookPreview mood={selected} />
            <span className="flex-1" />
            <NekoLookReset settings={settings} onChange={onChange} />
          </>
        ) : (
        <>
        <p className="flex min-w-0 flex-1 items-center gap-2 px-1.5 text-[11.5px] leading-snug text-white/50">
          <Sparkles size={15} className="shrink-0 text-white/45" />
          O brilho geral fica em Ajustes › Aparência › Estilo; aqui cada humor pode ter o seu.
        </p>
        <button
          type="button"
          disabled={!changed}
          onClick={() => save({ ...neko, moods: DEFAULT_NEKO.moods })}
          data-setting="neko.reset"
          className="mr-1.5 flex h-6.5 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[11.5px] font-semibold text-white/75 transition enabled:hover:bg-white/[0.14] disabled:opacity-40"
        >
          <RotateCcw size={12} />
          Restaurar humores
        </button>
        </>
        )}
      </div>

      {tab === 'look' ? (
        <SettingsNekoLook settings={settings} onChange={onChange} mood={selected} />
      ) : (
      <>
      {/* faixa de humores: escolhe qual editar (apagado = desligado) */}
      <div data-setting="neko.moods" className="grid shrink-0 grid-cols-7 gap-1 rounded-xl bg-white/[0.03] p-1">
        {MOOD_ORDER.map((id) => {
          const m = neko.moods[id]
          const s = resolveMoodStyle(id, neko)
          return (
            <button
              key={id}
              type="button"
              aria-pressed={selected === id}
              onClick={() => setSelected(id)}
              className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-1 py-1 transition ${selected === id ? 'bg-white/[0.14]' : 'hover:bg-white/[0.06]'}`}
            >
              <span className={m.on ? '' : 'opacity-40'}>
                <Neko mood={id} look={NO_LOOK} size={22} animated={false} title="" />
              </span>
              <span className="flex max-w-full items-center gap-1">
                <span className="size-1.5 shrink-0 rounded-full" style={{ background: s.color, opacity: m.on ? 1 : 0.35 }} />
                <span className={`truncate text-[11px] font-medium ${m.on ? 'text-white/90' : 'text-white/40'}`}>{MOODS[id].label}</span>
              </span>
            </button>
          )
        })}
      </div>

      {/* editor do humor escolhido */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-between px-1.5">
        <div className="flex items-center gap-3">
          <Neko mood={selected} look={NO_LOOK} size={44} title="" />
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-white">{MOODS[selected].label}</p>
            <p className="text-[11px] text-white/50">{isBase ? 'Humor base: nunca desliga' : current.on ? 'Ligado' : 'Desligado: o Neko pula esse humor'}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={current.on}
            aria-label={`Humor ${MOODS[selected].label}`}
            disabled={isBase}
            title={isBase ? 'Humor base: não desliga' : undefined}
            onClick={() => patchMood(selected, { on: !current.on })}
            className="flex shrink-0 rounded-full p-1 transition enabled:hover:bg-white/[0.06] disabled:opacity-45"
          >
            <Switch on={current.on} />
          </button>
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
          <p className="text-[11px] leading-snug text-amber-300/80">Com o Curioso desligado, o Neko não muda de cara quando o Claude pede permissão. O aviso em si continua aparecendo.</p>
        )}
      </div>
      </>
      )}
    </section>
  )
}
