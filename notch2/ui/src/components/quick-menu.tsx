import { Gamepad2, LocateFixed, PanelBottom, Power, RotateCw, Settings2, SlidersHorizontal, Timer, type LucideIcon } from 'lucide-react'

interface QuickMenuProps {
  game: boolean
  /** timer de foco: rodando? e duração escolhida nos Ajustes */
  focusRunning: boolean
  focusMinutes: number
  onGame: () => void
  onNote: () => void
  onSettings: () => void
  onFocus: () => void
  onReload: () => void
  onQuit: () => void
  /** só quando o notch foi arrastado para fora do centro do topo */
  onCenter?: () => void
  /** só quando o notch ainda não está na posição "barra" */
  onBar?: () => void
}

// Menu do botão direito: atalhos rápidos; fechar o notch fica só aqui e no ⏻ do painel
export function QuickMenu({ game, focusRunning, focusMinutes, onGame, onNote, onSettings, onFocus, onReload, onQuit, onCenter, onBar }: QuickMenuProps) {
  return (
    <div className="flex h-full items-center justify-center gap-1.5 px-3">
      <Item icon={Gamepad2} label={game ? 'Modo Jogo ligado' : 'Modo Jogo'} onClick={onGame} className={game ? 'bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30' : ''} />
      <Item icon={SlidersHorizontal} label="Note" onClick={onNote} />
      <Item icon={Settings2} label="Ajustes" onClick={onSettings} />
      <Item
        icon={Timer}
        label={focusRunning ? 'Parar foco' : `Foco ${focusMinutes} min`}
        onClick={onFocus}
        className={focusRunning ? 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30' : ''}
      />
      {onCenter && <Item icon={LocateFixed} label="Voltar pro centro" onClick={onCenter} />}
      {onBar && <Item icon={PanelBottom} label="Colocar como barra" onClick={onBar} />}
      <Item icon={RotateCw} label="Recarregar" onClick={onReload} iconOnly />
      <Item icon={Power} label="Fechar notch" onClick={onQuit} iconOnly className="text-rose-300 hover:bg-rose-500/20" />
    </div>
  )
}

function Item({ icon: Icon, label, onClick, className = '', iconOnly = false }: { icon: LucideIcon; label: string; onClick: () => void; className?: string; iconOnly?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={iconOnly ? label : undefined}
      aria-label={label}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] text-[12.5px] font-semibold text-white/85 transition hover:bg-white/[0.14] hover:text-white active:scale-95 ${iconOnly ? 'w-8 justify-center' : 'px-3'} ${className}`}
    >
      <Icon size={14} />
      {!iconOnly && label}
    </button>
  )
}
