import { useState, type CSSProperties, type ReactNode } from 'react'
import { Neko } from './neko'
import { SurfaceLayers } from './surface-layers'
import { MOODS, MOOD_ORDER, type Mood } from '../lib/moods'
import { NO_LOOK } from '../lib/neko'
import { resolveMoodStyle } from '../lib/neko-style'
import { styleVars, surfaceFor, type SurfaceKind } from '../lib/style'
import type { NekoSettings, StyleSettings, SurfaceStyle } from '../lib/settings'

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

// Prévia do Estilo: a faixa (Modo Notch) e o dock em miniatura, no humor escolhido nas bolinhas (a escolha é só da prévia)
export function StylePreview({ style, neko, solid }: { style: StyleSettings; neko: NekoSettings; solid: boolean }) {
  const [mood, setMood] = useState<Mood>('working')
  const notch = surfaceFor(style, 'notch')
  const dock = surfaceFor(style, 'dock')
  const notchLook = resolveMoodStyle(mood, neko, notch.glow.on)
  const dockLook = resolveMoodStyle(mood, neko, dock.glow.on)
  return (
    <div className="relative h-[54px] shrink-0 overflow-hidden rounded-xl" style={{ background: WALLPAPER }}>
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
      {/* Modo Notch: a faixa encostada no topo */}
      <Mini surface={notch} kind="box" color={notchLook.color} glow={notchLook.glow} solid={solid} floating={false} style={{ left: 140, top: 0, width: 150, height: 22, borderBottomLeftRadius: 11, borderBottomRightRadius: 11 }}>
        <Neko mood={mood} look={NO_LOOK} size={14} animated={false} title="" />
        <span className="text-[10px] font-semibold text-white/85 tabular-nums">14:48</span>
      </Mini>
      {/* Modo Dock: o dock na base */}
      <Mini surface={dock} kind="dockBase" color={dockLook.color} glow={dockLook.glow} solid={solid} floating style={{ right: 14, bottom: 5, width: 170, height: 24, borderRadius: 11 }}>
        <Neko mood={mood} look={NO_LOOK} size={14} animated={false} title="" />
        {DOCK_ICONS.map((c) => (
          <span key={c} className="size-3 rounded-[3px]" style={{ background: c }} />
        ))}
        <span className="text-[10px] font-semibold text-white/85 tabular-nums">14:48</span>
      </Mini>
    </div>
  )
}
