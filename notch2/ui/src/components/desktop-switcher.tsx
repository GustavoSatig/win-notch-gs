import { ChevronLeft, ChevronRight } from 'lucide-react'
import { stepDesktop, useVirtualDesktops } from '../hooks/use-virtual-desktops'
import { canStep, desktopStepLabel, desktopTitle, hasDesktops, type DesktopDir } from '../lib/virtual-desktops'

// Controle das áreas de trabalho virtuais do Windows: "‹ 2/3 ›". Só existe com a capacidade virtualDesktops e com duas ou mais áreas.
// Cada clique numa seta pede UM passo ao host (Ctrl+Win+seta); o número só muda quando o host manda a área nova. A seta da ponta fica desabilitada
// (sem dar a volta) e, com a troca pausada (anti-cheat, Modo Jogo, tela cheia), ficam só o número e a dica. `arrows={false}` = só o número (notch fechado
// que abre ao passar o mouse: o painel cobriria o clique em instantes). Sem animação em loop; o nome da área vai só na dica do mouse.
// data-dock-item e data-no-drag: o clique aqui não abre o painel do dock nem do notch e não arrasta o notch
export function DesktopSwitcher({ arrows = true }: { arrows?: boolean }) {
  const state = useVirtualDesktops()
  if (!hasDesktops(state)) return null
  const showArrows = arrows && !state.blocked
  return (
    <span
      data-desktop-switcher
      data-dock-item
      data-no-drag
      title={desktopTitle(state)}
      className="flex shrink-0 items-center text-[11.5px] font-semibold text-white/70 select-none"
    >
      {showArrows && <StepButton dir="prev" disabled={!canStep(state, 'prev')} />}
      <span data-desktop-number className="px-0.5 tabular-nums">
        {state.index}/{state.count}
      </span>
      {showArrows && <StepButton dir="next" disabled={!canStep(state, 'next')} />}
    </span>
  )
}

function StepButton({ dir, disabled }: { dir: DesktopDir; disabled: boolean }) {
  const label = desktopStepLabel(dir)
  const Glyph = dir === 'prev' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      data-desktop-step={dir}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => stepDesktop(dir)}
      className="grid h-5 w-3.5 place-items-center rounded-md text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-white/70"
    >
      <Glyph size={12} />
    </button>
  )
}
