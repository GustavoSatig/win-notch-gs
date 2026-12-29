import { useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { can } from '../lib/capabilities'
import { MOODS, MOOD_ORDER } from '../lib/moods'
import { BUILTIN_SKINS } from '../lib/neko-skins'
import { ACCENT_SWATCHES, BACKGROUND_SWATCHES, STYLE_PRESETS, gradientTop, isSolid, presetOf, presetSwatch, surfaceFor } from '../lib/style'
import type { ClosedItems, GlowStrength, NekoGestures, StyleSettings, SurfaceStyle } from '../lib/settings'
import { ChoiceRow, ToggleRow, type PageProps } from './remote-settings-pages'

// Telas Indicadores, Estilo e Neko dos ajustes do notch no celular (mesmos moldes de remote-settings-pages.tsx). Sem seletor de cor livre: só as amostras da paleta.
// Enfeites e cor própria de cada humor ficam no PC. `style` e `neko` vão inteiros no patch (o host valida pelo ConvertFrom-UiStyle e ConvertFrom-UiNeko)

const Stack = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-2">{children}</div>

const GROUP = 'flex flex-col gap-1.5 rounded-xl bg-white/[0.06] px-3 py-2'

/** Fileira de amostras de cor (alvo de 44 px); a marcada leva um ✓ */
function Swatches({ label, items, value, disabled, onPick }: { label: string; items: { label: string; color: string }[]; value: string | null; disabled?: boolean; onPick: (color: string) => void }) {
  return (
    <div role="group" aria-label={label} className={GROUP}>
      <span className="text-sm font-semibold text-white">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((c) => {
          const active = value !== null && value.toUpperCase() === c.color.toUpperCase()
          return (
            <button
              key={c.color}
              type="button"
              aria-label={c.label}
              aria-pressed={active}
              disabled={disabled}
              onClick={() => onPick(c.color)}
              className={`grid size-11 place-items-center rounded-full ring-1 ring-white/20 transition active:scale-95 disabled:opacity-40 ${active ? 'ring-2 ring-white' : ''}`}
              style={{ background: c.color }}
            >
              {active && <Check size={16} strokeWidth={3.5} className="text-white mix-blend-difference" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const CLOSED: { id: keyof ClosedItems; label: string; detail: string }[] = [
  { id: 'mascot', label: 'Neko', detail: 'Mascote com o humor do Claude' },
  { id: 'time', label: 'Hora', detail: 'Relógio' },
  { id: 'seconds', label: 'Segundos', detail: 'Mostra 14:48:07 em vez de 14:48' },
  { id: 'media', label: 'Música', detail: 'Capa do que está tocando' },
  { id: 'limit', label: 'Limite', detail: 'Ampulheta e a hora da volta quando o limite do Claude acaba' },
  { id: 'system', label: 'CPU e RAM', detail: 'Uso atual, atualizado a cada 3 s' },
  { id: 'battery', label: 'Bateria', detail: 'Porcentagem só fora da tomada' },
  { id: 'queue', label: 'Fila', detail: 'Quantos prompts tem na fila' },
  { id: 'fps', label: 'FPS', detail: 'FPS ao vivo no Modo Jogo com o jogo em janela' },
  { id: 'usage', label: 'Uso da IA', detail: 'Barrinhas com o % usado das janelas de 5 h e da semana' },
  { id: 'agents', label: 'Agentes', detail: 'Uma bolinha por subagente do Claude rodando' },
]

export function ClosedPage({ settings, caps, locked, change }: PageProps) {
  const m = settings.modules
  // dependem de um módulo desligado ou de uma capacidade que o PC não tem
  const why: Partial<Record<keyof ClosedItems, string>> = {
    seconds: settings.closed.time ? undefined : 'Ligue a Hora para usar',
    fps: can(caps, 'fps') ? undefined : 'Indisponível: este PC não lê o FPS',
    media: m.media ? undefined : 'Ligue o módulo Música para usar',
    queue: m.queue ? undefined : 'Ligue o módulo Fila para usar',
    usage: m.usage ? undefined : 'Ligue o módulo Uso da IA para usar',
    agents: m.agents ? undefined : 'Ligue o módulo Agentes para usar',
  }
  return (
    <Stack>
      {CLOSED.map(({ id, label, detail }) => (
        <ToggleRow key={id} label={label} detail={why[id] ?? detail} on={settings.closed[id] && !why[id]} disabled={locked || Boolean(why[id])} onChange={(on) => change({ closed: { [id]: on } })} />
      ))}
      <ToggleRow label="Modo fino" detail="Só uma linha no topo; avisos de baixa prioridade somem" on={settings.thin} disabled={locked} onChange={(thin) => change({ thin })} />
    </Stack>
  )
}

const STRENGTHS: { value: GlowStrength; label: string }[] = [
  { value: 'soft', label: 'Suave' },
  { value: 'medium', label: 'Média' },
  { value: 'strong', label: 'Forte' },
]

export function StylePage({ settings, caps, locked, change }: PageProps) {
  const solid = isSolid(caps)
  const style = settings.style
  const [pickedSide, setSide] = useState<'notch' | 'dock'>('notch')
  const side = style.dockSameAsNotch ? 'notch' : pickedSide
  const s = surfaceFor(style, side)
  const preset = presetOf(s)
  const save = (next: StyleSettings) => change({ style: next })
  const saveSide = (next: SurfaceStyle) => save({ ...style, [side]: next })
  const part = <K extends 'background' | 'border' | 'glow'>(key: K, value: Partial<SurfaceStyle[K]>) => saveSide({ ...s, [key]: { ...s[key], ...value } })
  const toggleSame = (same: boolean) => save(same ? { ...style, dockSameAsNotch: true } : { ...style, dockSameAsNotch: false, dock: style.notch })
  const borderColor = s.border.color
  return (
    <Stack>
      <div role="group" aria-label="Temas prontos" className={GROUP}>
        <span className="text-sm font-semibold text-white">Tema {preset === null && <span className="font-normal text-white/50">· Personalizado</span>}</span>
        <div className="flex flex-wrap gap-1.5">
          {STYLE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={preset === p.id}
              disabled={locked}
              onClick={() => saveSide(p.surface)}
              className={`flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40 ${preset === p.id ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white/85 ring-1 ring-white/15'}`}
            >
              <span aria-hidden="true" className="size-4 rounded-full ring-1 ring-white/30" style={{ background: presetSwatch(p) }} />
              {p.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-white/45">A cor de destaque se escolhe no PC.</span>
      </div>
      <ToggleRow label="Dock igual ao notch" detail="O dock usa o mesmo estilo do notch" on={style.dockSameAsNotch} disabled={locked} onChange={toggleSame} />
      {!style.dockSameAsNotch && <ChoiceRow label="Editando o estilo do" value={side} disabled={locked} options={[{ value: 'notch', label: 'Notch' }, { value: 'dock', label: 'Dock' }]} onChange={setSide} />}
      <Swatches label="Fundo" items={BACKGROUND_SWATCHES} value={s.background.color} disabled={locked} onPick={(color) => part('background', { color, top: s.background.top === null ? null : (BACKGROUND_SWATCHES.find((b) => b.color === color)?.top ?? gradientTop(color)) })} />
      <ToggleRow label="Degradê" detail="Mais escuro em cima, clareando para baixo" on={s.background.top !== null && !solid} disabled={locked || solid} onChange={(on) => part('background', { top: on ? gradientTop(s.background.color) : null })} />
      <ToggleRow label="Tom do humor no fundo" detail="Um toque da cor do humor embaixo" on={s.background.moodTint} disabled={locked} onChange={(moodTint) => part('background', { moodTint })} />
      <ToggleRow label="Borda" on={s.border.on} disabled={locked} onChange={(on) => part('border', { on })} />
      <ChoiceRow label="Cor da borda" value={borderColor === 'mood' || borderColor === 'neutral' ? borderColor : 'swatch'} disabled={locked || !s.border.on} options={[{ value: 'mood', label: 'Humor' }, { value: 'neutral', label: 'Neutra' }, ...(borderColor !== 'mood' && borderColor !== 'neutral' ? [{ value: 'swatch', label: 'Cor' }] : [])]} onChange={(v) => v !== 'swatch' && part('border', { color: v })} />
      <Swatches label="Cor fixa da borda" items={ACCENT_SWATCHES} value={borderColor === 'mood' || borderColor === 'neutral' ? null : borderColor} disabled={locked || !s.border.on} onPick={(color) => part('border', { color })} />
      <ChoiceRow label="Largura da borda" value={s.border.width} disabled={locked || !s.border.on} options={[{ value: 1, label: '1 px' }, { value: 2, label: '2 px' }]} onChange={(width) => part('border', { width: width as 1 | 2 })} />
      <ToggleRow label="Brilho" detail={solid ? 'Sem compositor neste PC: estilo sólido, sem brilho' : 'Luz em volta do notch'} on={s.glow.on && !solid} disabled={locked || solid} onChange={(on) => part('glow', { on })} />
      {!solid && (
        <>
          <ChoiceRow label="Cor do brilho" value={s.glow.color === 'mood' ? 'mood' : 'swatch'} disabled={locked || !s.glow.on} options={[{ value: 'mood', label: 'Humor' }, ...(s.glow.color !== 'mood' ? [{ value: 'swatch', label: 'Cor' }] : [])]} onChange={(v) => v === 'mood' && part('glow', { color: 'mood' })} />
          <Swatches label="Cor fixa do brilho" items={ACCENT_SWATCHES} value={s.glow.color === 'mood' ? null : s.glow.color} disabled={locked || !s.glow.on} onPick={(color) => part('glow', { color })} />
          <ChoiceRow label="Força do brilho" value={s.glow.strength} disabled={locked || !s.glow.on} options={STRENGTHS} onChange={(strength) => part('glow', { strength })} />
        </>
      )}
      <ToggleRow label="Limite do Claude na borda" detail="A linha de baixo da faixa e do dock mostra o % usado da janela de 5 h" on={style.limitOnEdge} disabled={locked} onChange={(limitOnEdge) => save({ ...style, limitOnEdge })} />
    </Stack>
  )
}

const GESTURES: { value: NekoGestures; label: string }[] = [
  { value: 'none', label: 'Nenhum' },
  { value: 'events', label: 'Nos eventos' },
  { value: 'all', label: 'Todos' },
]

export function NekoPage({ settings, locked, change }: PageProps) {
  const neko = settings.neko
  const builtin = BUILTIN_SKINS.some((k) => k.id === neko.species)
  const species = [...BUILTIN_SKINS.map((k) => ({ value: k.id, label: k.name })), ...(builtin ? [] : [{ value: neko.species, label: `Do PC (${neko.species})` }])]
  return (
    <Stack>
      <ToggleRow label="Brilho do Neko" detail="Luz em volta do notch na cor do humor" on={neko.glow} disabled={locked} onChange={(glow) => change({ neko: { ...neko, glow } })} />
      <ChoiceRow label="Gestos" value={neko.gestures} disabled={locked} options={GESTURES} onChange={(gestures) => change({ neko: { ...neko, gestures } })} />
      <div role="group" aria-label="Bicho" className={GROUP}>
        <span className="text-sm font-semibold text-white">Bicho</span>
        <div className="flex flex-wrap gap-1.5">
          {species.map((k) => (
            <button
              key={k.value}
              type="button"
              aria-pressed={neko.species === k.value}
              disabled={locked}
              onClick={() => change({ neko: { ...neko, species: k.value } })}
              className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40 ${neko.species === k.value ? 'bg-emerald-400 text-black' : 'bg-white/10 text-white/85 ring-1 ring-white/15'}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <h3 className="px-1 pt-1 text-xs font-semibold text-white/50">Humores</h3>
      {MOOD_ORDER.map((mood) => (
        <ToggleRow
          key={mood}
          label={MOODS[mood].label}
          detail={mood === 'idle' ? 'Sempre ligado' : undefined}
          on={mood === 'idle' || neko.moods[mood].on}
          disabled={locked || mood === 'idle'}
          onChange={(on) => change({ neko: { ...neko, moods: { ...neko.moods, [mood]: { ...neko.moods[mood], on } } } })}
        />
      ))}
      <p className="px-1 text-xs text-white/45">Enfeites e a cor de cada humor ficam no PC (Ajustes › Neko).</p>
    </Stack>
  )
}
