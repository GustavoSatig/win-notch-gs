import { Gamepad2, LocateFixed, Power, RotateCw, Settings2, SlidersHorizontal, type LucideIcon } from 'lucide-react'

interface QuickMenuProps {
  game: boolean
  onGame: () => void
  onNote: () => void
  onSettings: () => void
  onReload: () => void
  onQuit: () => void
  /** só quando o notch foi arrastado para fora do centro do topo */
  onCenter?: () => void
}

// Menu do botão direito: atalhos rápidos; fechar o notch fica só aqui e no ⏻ do painel
export function QuickMenu({ game, onGame, onNote, onSettings, onReload, onQuit, onCenter }: QuickMenuProps) {
  return (
    <div className="flex h-full items-center justify-center gap-1.5 px-3">
      <Item icon={Gamepad2} label={game ? 'Modo Jogo ligado' : 'Modo Jogo'} onClick={onGame} className={game ? 'bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30' : ''} />
      <Item icon={SlidersHorizontal} label="Note" onClick={onNote} />
      <Item icon={Settings2} label="Ajustes" onClick={onSettings} />
      {onCenter && <Item icon={LocateFixed} label="Voltar pro centro" onClick={onCenter} />}
      <Item icon={RotateCw} label="Recarregar" onClick={onReload} />
      <Item icon={Power} label="Fechar notch" onClick={onQuit} className="text-rose-300 hover:bg-rose-500/20" />
    </div>
  )
}

function Item({ icon: Icon, label, onClick, className = '' }: { icon: LucideIcon; label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] px-3 text-[12.5px] font-semibold text-white/85 transition hover:bg-white/[0.14] hover:text-white active:scale-95 ${className}`}
    >
      <Icon size={14} />
      {label}
    </button>
  )
}
