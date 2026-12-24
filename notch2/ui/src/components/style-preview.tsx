import { useState, type CSSProperties, type ReactNode } from 'react'
import { Pause } from 'lucide-react'
import { Neko } from './neko'
import { MediaWave } from './media-parts'
import { Switch } from './option-row'
import { PanelTabsBar } from './panel-tabs-bar'
import { Segmented } from './settings-parts'
import { SurfaceLayers } from './surface-layers'
import { MOODS, MOOD_ORDER, type Mood } from '../lib/moods'
import { NO_LOOK } from '../lib/neko'
import { resolveMoodStyle } from '../lib/neko-style'
import { styleVars, surfaceFor, type SurfaceKind } from '../lib/style'
import { TABS } from '../lib/panel-tabs'
import type { NekoSettings, StyleSettings, SurfaceStyle } from '../lib/settings'

const NOOP = () => {}
const PREVIEW_TABS = TABS.slice(0, 4)
type PreviewState = 'closed' | 'open'
const STATES: { id: PreviewState; label: string }[] = [
  { id: 'closed', label: 'Fechado' },
  { id: 'open', label: 'Aberto' },
]

// Papel de parede falso da prévia (o notch de verdade fica sobre a área de trabalho)
const WALLPAPER = 'radial-gradient(260px 120px at 25% 120%, #1d4ed8 0%, transparent 70%), radial-gradient(220px 110px at 85% 0%, #4338ca 0%, transparent 65%), #0b1020'
const DOCK_ICONS = ['#d97757', '#2f80ed', '#e8b339', '#3ddc84', '#8a8f98']

interface MiniProps {
  surface: SurfaceStyle
  kind: SurfaceKind
  color: string
  glow: boolean
  solid: boolean
  floating: boolean
  style: CSSProperties
  children: ReactNode
}

// Uma peça em miniatura com as mesmas camadas e variáveis do notch de verdade
function Mini({ surface, kind, color, glow, solid, floating, style, children }: MiniProps) {
  return (
    <div className="notch absolute" data-glow={glow} data-floating={floating} data-solid={solid} style={{ ...styleVars(surface, color, kind), ...style } as CSSProperties}>
      <SurfaceLayers kind={kind} />
      <div className="absolute inset-0 flex items-center justify-center gap-1.5 overflow-hidden" style={{ borderRadius: 'inherit' }}>
        {children}
      </div>
    </div>
  )
}

// Prévia do Estilo (96 px): Fechado = a faixa (Modo Notch) e o dock em miniatura; Aberto = o painel com as abas, o botão de tocar, a onda e um interruptor, com os componentes de verdade
// (por isso mostram o destaque, as abas e o movimento escolhidos). O humor vem das bolinhas (a escolha é só da prévia)
export function StylePreview({ style, neko, solid }: { style: StyleSettings; neko: NekoSettings; solid: boolean }) {
  const [mood, setMood] = useState<Mood>('working')
  const [state, setState] = useState<PreviewState>('closed')
  const notch = surfaceFor(style, 'notch')
  const dock = surfaceFor(style, 'dock')
  const notchLook = resolveMoodStyle(mood, neko, notch.glow.on)
  const dockLook = resolveMoodStyle(mood, neko, dock.glow.on)
  return (
    <div data-look-preview={state} className="relative h-[96px] shrink-0 overflow-hidden rounded-xl" style={{ background: WALLPAPER }}>
      {/* humor da prévia */}
      <div className="absolute top-1.5 left-2 flex flex-col items-start gap-1">
        <Neko mood={mood} look={NO_LOOK} size={24} animated={false} title="" />
        <div className="flex gap-1" role="radiogroup" aria-label="Humor da prévia">
          {MOOD_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mood === id}
              title={MOODS[id].label}
              aria-label={MOODS[id].label}
              onClick={() => setMood(id)}
              className={`size-[11px] rounded-full transition hover:scale-110 ${mood === id ? 'ring-2 ring-white/80' : ''}`}
              style={{ background: resolveMoodStyle(id, neko).color }}
            />
          ))}
        </div>
      </div>
      <div className="absolute top-1.5 right-1.5 z-10 w-[132px]">
        <Segmented options={STATES} value={state} onChange={setState} />
      </div>
      {state === 'closed' ? (
        <>
          {/* Modo Notch: a faixa encostada no topo */}
          <Mini surface={notch} kind="box" color={notchLook.color} glow={notchLook.glow} solid={solid} floating={false} style={{ left: 140, top: 0, width: 150, height: 22, borderBottomLeftRadius: 11, borderBottomRightRadius: 11 }}>
            <Neko mood={mood} look={NO_LOOK} size={14} animated={false} title="" />
            <span className="text-[10px] font-semibold text-white/85 tabular-nums">14:48</span>
          </Mini>
          {/* Modo Dock: o dock na base */}
          <Mini surface={dock} kind="dockBase" color={dockLook.color} glow={dockLook.glow} solid={solid} floating style={{ right: 14, bottom: 8, width: 170, height: 24, borderRadius: 11 }}>
            <Neko mood={mood} look={NO_LOOK} size={14} animated={false} title="" />
            {DOCK_ICONS.map((c) => (
              <span key={c} className="size-3 rounded-[3px]" style={{ background: c }} />
            ))}
            <span className="text-[10px] font-semibold text-white/85 tabular-nums">14:48</span>
          </Mini>
        </>
      ) : (
        // Painel aberto: abas, e embaixo o botão de tocar, a onda (parada) e um interruptor ligado
        <Mini surface={notch} kind="box" color={notchLook.color} glow={notchLook.glow} solid={solid} floating={false} style={{ left: 114, top: 0, width: 304, height: 82, borderBottomLeftRadius: 16, borderBottomRightRadius: 16 }}>
          <div className="flex w-full flex-col items-center gap-1.5 px-3">
            <PanelTabsBar tabs={PREVIEW_TABS} activeTab="now" covered={false} onPick={NOOP} queueCount={0} workDot={null} chatUnread={false} />
            <div className="flex w-full items-center gap-2">
              <span className="media-btn media-play grid size-6 shrink-0 place-items-center rounded-full bg-white/10">
                <Pause size={12} fill="currentColor" />
              </span>
              <MediaWave wavy moving={false} progress={42} height={12} wavelength={16} accent={null} />
              <Switch on />
            </div>
          </div>
        </Mini>
      )}
    </div>
  )
}
