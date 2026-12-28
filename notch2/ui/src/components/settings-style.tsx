import { useContext, useState, type ReactNode } from 'react'
import { Check, GlassWater, Layers, Paintbrush, PanelTop, Pipette, RectangleHorizontal, RotateCcw, Sparkles, Wind } from 'lucide-react'
import { Switch } from './option-row'
import { Field, Segmented, SettingsTabs, type SettingsPageProps } from './settings-parts'
import { StylePreview } from './style-preview'
import { CapabilitiesContext } from '../hooks/use-capabilities'
import { useSystemReduced } from '../hooks/use-motion-level'
import { ACCENT_COLORS, DEFAULT_LOOK, MOTION_OPTIONS, type AccentChoice, type GlassLevel, type LookSettings, type TabsLook } from '../lib/look'
import { canWallpaper } from '../lib/capabilities'
import { ACCENT_SWATCHES, BACKGROUND_SWATCHES, DEFAULT_STYLE, STYLE_PRESETS, clampDark, gradientTop, isSolid, presetOf, surfaceFor } from '../lib/style'
import type { SettingsPage } from '../lib/settings-pages'
import type { GlowStrength, SurfaceStyle } from '../lib/settings'

type Side = 'notch' | 'dock'

const SIDES: { id: Side; label: string }[] = [
  { id: 'notch', label: 'Notch' },
  { id: 'dock', label: 'Dock' },
]
const WIDTHS: { id: string; width: 1 | 2; label: string }[] = [
  { id: '1', width: 1, label: '1 px' },
  { id: '2', width: 2, label: '2 px' },
]
const TAB_LOOKS: { id: TabsLook; label: string }[] = [
  { id: 'icons', label: 'Ícones' },
  { id: 'text', label: 'Texto' },
]
const GLASS_OPTIONS: { id: GlassLevel; label: string; hint: string }[] = [
  { id: 'off', label: 'Não', hint: 'Fundo sólido, como sempre' },
  { id: 'soft', label: 'Suave', hint: 'Deixa passar um pouco do papel de parede; mais se ele for escuro' },
  { id: 'strong', label: 'Forte', hint: 'Deixa passar bem mais; com papel claro segura, para o texto continuar legível' },
]
const STRENGTHS: { id: GlowStrength; label: string }[] = [
  { id: 'soft', label: 'Suave' },
  { id: 'medium', label: 'Médio' },
  { id: 'strong', label: 'Forte' },
]

// Bolinha de cor (marcada com um ✓)
function Dot({ color, label, active, onClick, disabled = false }: { color: string; label: string; active: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-[17px] shrink-0 place-items-center rounded-full ring-1 ring-white/15 transition enabled:hover:scale-110 disabled:opacity-40 ${active ? 'ring-2 ring-white/80' : ''}`}
      style={{ background: color }}
    >
      {active && <Check size={10} strokeWidth={3.5} className="text-white mix-blend-difference" />}
    </button>
  )
}

// Pílula de texto (Humor, Neutra, Degradê...): marcada = acesa
function Pill({ active, onClick, children, disabled = false, title }: { active: boolean; onClick: () => void; children: ReactNode; disabled?: boolean; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={`h-[19px] shrink-0 rounded-full px-2 text-[11px] font-semibold transition disabled:opacity-40 ${active ? 'bg-white/[0.18] text-white' : 'bg-white/[0.05] text-white/50 enabled:hover:text-white/85'}`}
    >
      {children}
    </button>
  )
}

// Chave pequena (liga/desliga a borda ou o brilho)
function Toggle({ on, label, onClick, disabled = false }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} disabled={disabled} onClick={onClick} className="flex shrink-0 rounded-full transition disabled:opacity-40">
      <Switch on={on} />
    </button>
  )
}

// Ajustes › Aparência › Estilo: abas, prévia, temas, notch e dock (mesmo estilo ou cada um o seu) e as linhas Fundo, Borda e Brilho
export function SettingsStyle({ settings, onChange, onNavigate }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void }) {
  const caps = useContext(CapabilitiesContext)
  const solid = isSolid(caps)
  const glassAvailable = canWallpaper(caps) && !solid // o vidro lê o papel de parede do Windows; sem a capacidade (Linux, host antigo) o ajuste nem aparece
  const style = settings.style
  const [pickedSide, setSide] = useState<Side>('notch')
  const side: Side = style.dockSameAsNotch ? 'notch' : pickedSide
  const s = surfaceFor(style, side)
  const preset = presetOf(s)

  const saveSide = (next: SurfaceStyle) => onChange({ ...settings, style: style.dockSameAsNotch ? { ...style, notch: next } : { ...style, [side]: next } })
  const patch = <K extends keyof SurfaceStyle>(key: K, value: Partial<SurfaceStyle[K]>) => saveSide({ ...s, [key]: { ...s[key], ...value } })
  // Desligar "mesmo estilo": o dock começa igual ao notch
  const toggleSame = () =>
    onChange({ ...settings, style: style.dockSameAsNotch ? { ...style, dockSameAsNotch: false, dock: style.notch } : { ...style, dockSameAsNotch: true } })
  const look = settings.look
  const reduced = useSystemReduced()
  const saveLook = (patchLook: Partial<LookSettings>) => onChange({ ...settings, look: { ...look, ...patchLook } })
  const changed = JSON.stringify(style) !== JSON.stringify(DEFAULT_STYLE) || JSON.stringify(look) !== JSON.stringify(DEFAULT_LOOK)
  const clamped = clampDark(s.background.color) !== s.background.color.toUpperCase() || (s.background.top !== null && clampDark(s.background.top) !== s.background.top.toUpperCase())
  const dockNote = !solid && side === 'dock' ? 'Na base do dock o brilho fica por dentro' : undefined
  const note = [dockNote, clamped ? 'Cor clara demais no config: aparece escurecida' : ''].filter(Boolean).join(' · ')

  return (
    <section className="card flex min-h-0 min-w-0 flex-1 flex-col gap-[4px] py-1.5">
      {/* abas e, à direita, o tema Personalizado (nenhum bate com os valores deste lado) e o botão Padrão */}
      <div className="flex shrink-0 items-center gap-2 px-1.5">
        <SettingsTabs page="style" onNavigate={onNavigate} />
        <span className="flex-1" />
        {!note && (
          <button type="button" onClick={() => onNavigate('neko')} className="min-w-0 truncate text-[11px] text-white/45 transition hover:text-white/80">
            Cores dos humores: Ajustes › Neko
          </button>
        )}
        {preset === null && <span className="flex h-[21px] shrink-0 items-center rounded-full bg-white/[0.18] px-2 text-[11px] font-semibold text-white">Personalizado</span>}
        <button
          type="button"
          disabled={!changed}
          onClick={() => onChange({ ...settings, style: DEFAULT_STYLE, look: DEFAULT_LOOK })}
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[11.5px] font-semibold text-white/75 transition enabled:hover:bg-white/[0.14] disabled:opacity-40"
        >
          <RotateCcw size={12} />
          Padrão
        </button>
      </div>

      <StylePreview style={style} neko={settings.neko} solid={solid} />

      {/* a prévia e as abas ficam fixas no topo; o resto da página rola */}
      <div data-style-scroll className="notch-scroll flex min-h-0 flex-1 flex-col gap-[4px] overflow-y-auto">
      {/* temas: o aceso é deduzido dos valores (Personalizado quando nenhum bate) */}
      <div data-setting="style.theme" className="flex shrink-0 flex-wrap items-center gap-1 px-1">
        {STYLE_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            aria-pressed={preset === p.id}
            onClick={() => onChange({ ...settings, style: style.dockSameAsNotch ? { ...style, notch: p.surface } : { ...style, [side]: p.surface }, look: { ...look, accent: p.accent, ...(p.glass && glassAvailable ? { glass: p.glass } : null) } })}
            className={`flex h-[21px] items-center gap-1.5 rounded-full pr-2 pl-1 text-[11px] font-semibold transition ${preset === p.id ? 'bg-white/[0.18] text-white' : 'bg-white/[0.05] text-white/55 hover:text-white/85'}`}
          >
            <span
              className="size-[13px] rounded-full"
              style={{
                background: `linear-gradient(180deg, ${p.surface.background.top ?? p.surface.background.color}, ${p.surface.background.color})`,
                boxShadow: p.surface.border.on ? `inset 0 0 0 ${p.surface.border.width}px ${p.surface.border.color === 'neutral' ? 'rgb(255 255 255 / 0.35)' : p.surface.border.color === 'mood' ? '#8B7CFF' : p.surface.border.color}` : 'inset 0 0 0 1px rgb(255 255 255 / 0.1)',
              }}
            />
            {p.label}
          </button>
        ))}
      </div>

      <Field icon={<Pipette size={14} />} label="Destaque" settingId="style.accent" wide>
        <div className="flex items-center gap-1">
          <Pill active={look.accent === 'white'} onClick={() => saveLook({ accent: 'white' })} title="O de sempre: botões e controles em branco">Branco</Pill>
          <Pill active={look.accent === 'mood'} onClick={() => saveLook({ accent: 'mood' })} title="A cor do humor do Neko">Humor</Pill>
          <Pill active={look.accent === 'cover'} onClick={() => saveLook({ accent: 'cover' })} title="A cor da capa da música que toca">Capa</Pill>
          {ACCENT_COLORS.map((c) => (
            <Dot key={c.color} color={c.color} label={c.label} active={look.accent === (c.color as AccentChoice)} onClick={() => saveLook({ accent: c.color })} />
          ))}
        </div>
      </Field>

      <Field icon={<Wind size={14} />} label="Movimento" settingId="style.motion" wide>
        <div className="flex items-center gap-1">
          {MOTION_OPTIONS.map((m) => (
            <Pill key={m.id} active={look.motion === m.id} onClick={() => saveLook({ motion: m.id })} title={m.hint}>
              {m.label}
            </Pill>
          ))}
          {reduced && look.motion === 'auto' && <span className="ml-1 truncate text-[11px] text-white/45">O Windows está pedindo menos movimento</span>}
        </div>
      </Field>

      <Field icon={<PanelTop size={14} />} label="Abas" settingId="style.tabs" wide>
        <div className="flex items-center gap-1">
          {TAB_LOOKS.map((t) => (
            <Pill key={t.id} active={look.tabs === t.id} onClick={() => saveLook({ tabs: t.id })}>
              {t.label}
            </Pill>
          ))}
        </div>
      </Field>

      {glassAvailable && (
        <Field icon={<GlassWater size={14} />} label="Vidro" settingId="style.glass" wide>
          <div className="flex items-center gap-1">
            {GLASS_OPTIONS.map((g) => (
              <Pill key={g.id} active={look.glass === g.id} onClick={() => saveLook({ glass: g.id })} title={g.hint}>
                {g.label}
              </Pill>
            ))}
            <span className="ml-1 truncate text-[11px] text-white/45">Mostra as cores do papel de parede, não as janelas de trás</span>
          </div>
        </Field>
      )}

      {/* notch e dock */}
      <div className="flex shrink-0 items-center gap-2 px-1.5">
        <button type="button" role="switch" aria-checked={style.dockSameAsNotch} data-setting="style.same" onClick={toggleSame} className="flex items-center gap-2 rounded-full pr-1 text-[12px] font-medium text-white/85">
          <Switch on={style.dockSameAsNotch} />
          Mesmo estilo no dock
        </button>
        <div className={`w-[130px] ${style.dockSameAsNotch ? 'pointer-events-none opacity-35' : ''}`} aria-disabled={style.dockSameAsNotch}>
          <Segmented options={SIDES} value={side} onChange={setSide} />
        </div>
        <span className="flex-1" />
        {/* limite do Claude na linha de baixo (vale para os dois lados) */}
        <button
          type="button"
          role="switch"
          aria-checked={style.limitOnEdge}
          data-setting="style.limit"
          title="A linha de baixo da faixa e do dock mostra o % usado da janela de 5 h"
          onClick={() => onChange({ ...settings, style: { ...style, limitOnEdge: !style.limitOnEdge } })}
          className="flex shrink-0 items-center gap-2 rounded-full pr-1 text-[12px] font-medium whitespace-nowrap text-white/85"
        >
          <Switch on={style.limitOnEdge} />
          Limite do Claude na borda
        </button>
      </div>

      <Field icon={<Paintbrush size={14} />} label="Fundo" settingId="style.background" wide>
        <div className="flex items-center gap-1">
          {BACKGROUND_SWATCHES.map((c) => (
            <Dot key={c.color} color={c.color} label={c.label} active={s.background.color.toUpperCase() === c.color} onClick={() => patch('background', { color: c.color, top: s.background.top === null ? null : c.top })} />
          ))}
          <span className="w-1" />
          <Pill active={s.background.top !== null} onClick={() => patch('background', { top: s.background.top === null ? gradientTop(s.background.color) : null })} title="Mais escuro em cima, clareando para baixo">
            Degradê
          </Pill>
          <Pill active={s.background.moodTint} onClick={() => patch('background', { moodTint: !s.background.moodTint })} title="Um toque da cor do humor embaixo">
            Tom do humor
          </Pill>
        </div>
      </Field>

      <Field icon={<RectangleHorizontal size={14} />} label="Borda" settingId="style.border" wide>
        <div className="flex items-center gap-1">
          <Toggle on={s.border.on} label="Borda" onClick={() => patch('border', { on: !s.border.on })} />
          <span className="w-0.5" />
          <Pill active={s.border.color === 'mood'} disabled={!s.border.on} onClick={() => patch('border', { color: 'mood' })}>Humor</Pill>
          <Pill active={s.border.color === 'neutral'} disabled={!s.border.on} onClick={() => patch('border', { color: 'neutral' })}>Neutra</Pill>
          {ACCENT_SWATCHES.map((c) => (
            <Dot key={c.color} color={c.color} label={c.label} disabled={!s.border.on} active={s.border.color === c.color} onClick={() => patch('border', { color: c.color })} />
          ))}
          <span className="flex-1" />
          {WIDTHS.map((w) => (
            <Pill key={w.id} active={s.border.width === w.width} disabled={!s.border.on} onClick={() => patch('border', { width: w.width })}>
              {w.label}
            </Pill>
          ))}
        </div>
      </Field>

      <Field icon={<Sparkles size={14} />} label="Brilho" settingId="style.glow" wide>
        <div className="flex items-center gap-1" title={dockNote}>
          <Toggle on={s.glow.on && !solid} label="Brilho" disabled={solid} onClick={() => patch('glow', { on: !s.glow.on })} />
          <span className="w-0.5" />
          {solid ? (
            // sem compositor não há brilho: o motivo fica no lugar das opções
            <span className="text-[11px] text-white/45">Sem compositor: estilo sólido, sem brilho</span>
          ) : (
            <>
              <Pill active={s.glow.color === 'mood'} disabled={!s.glow.on} onClick={() => patch('glow', { color: 'mood' })}>Humor</Pill>
              {ACCENT_SWATCHES.map((c) => (
                <Dot key={c.color} color={c.color} label={c.label} disabled={!s.glow.on} active={s.glow.color === c.color} onClick={() => patch('glow', { color: c.color })} />
              ))}
              <span className="flex-1" />
              {STRENGTHS.map((g) => (
                <Pill key={g.id} active={s.glow.strength === g.id} disabled={!s.glow.on} onClick={() => patch('glow', { strength: g.id })}>
                  {g.label}
                </Pill>
              ))}
            </>
          )}
        </div>
      </Field>

      {/* a nota (dock ou cor escurecida) só aparece quando existe; sem ela, o link das cores dos humores fica na linha das abas */}
      {note && (
        <p className="flex h-[12px] shrink-0 items-center gap-1.5 px-1.5 text-[11px] leading-none text-white/45" title={note}>
          <Layers size={12} className="shrink-0" />
          <span className="truncate">{note}</span>
        </p>
      )}
      </div>
    </section>
  )
}
