import { useCan } from '../hooks/use-capabilities'
import { Activity, Gamepad2, LocateFixed, Minus, MonitorUp, PanelBottom, PanelTop, Power, Settings2, SlidersHorizontal, Timer, type LucideIcon } from 'lucide-react'

interface QuickMenuProps {
  game: boolean
  /** timer de foco: rodando? e duração escolhida nos Ajustes */
  focusRunning: boolean
  focusMinutes: number
  onGame: () => void
  onNote: () => void
  onSettings: () => void
  onFocus: () => void
  onQuit: () => void
  /** só quando o notch foi arrastado para fora do centro do topo */
  onCenter?: () => void
  /** está no Modo Dock (o item vira "Virar notch") */
  docked?: boolean
  /** troca o modo (Notch ↔ Dock) */
  onLayout?: () => void
  /** Gerenciador de Tarefas (o dock substitui a barra do Windows, que tinha esse item no botão direito); só no Modo Dock com os atalhos do Windows */
  onTaskmgr?: () => void
  /** "Gerenciador" só com ícone (janela estreita, tamanho G) */
  taskmgrCompact?: boolean
  /** Modo fino ligado (o item vira "Modo normal") */
  thin?: boolean
  /** liga e desliga o Modo fino (só ícone: a largura do menu conta com ele em quickMenuWidth) */
  onThin?: () => void
  /** só com mais de uma tela: manda o notch para a próxima (com ele, "centro" e "virar" viram só ícone para caber) */
  screen?: { label: string; title: string; onClick: () => void }
}

// Menu do botão direito: atalhos rápidos; fechar o notch fica aqui e em Ajustes › Sobre
export function QuickMenu({ game, focusRunning, focusMinutes, onGame, onNote, onSettings, onFocus, onQuit, onCenter, docked = false, onLayout, onTaskmgr, taskmgrCompact = false, thin = false, onThin, screen }: QuickMenuProps) {
  const compact = Boolean(screen)
  const canGame = useCan('gameMode') // o Modo Jogo usa scripts do Windows
  return (
    <div className="flex h-full items-center justify-center gap-1.5 px-3">
      {canGame && <Item icon={Gamepad2} label={game ? 'Modo Jogo ligado' : 'Modo Jogo'} onClick={onGame} className={game ? 'bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30' : ''} />}
      <Item icon={SlidersHorizontal} label="Controle" onClick={onNote} />
      <Item icon={Settings2} label="Ajustes" onClick={onSettings} />
      <Item
        icon={Timer}
        label={focusRunning ? 'Parar foco' : `Foco ${focusMinutes} min`}
        onClick={onFocus}
        className={focusRunning ? 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30' : ''}
      />
      {onTaskmgr && <Item icon={Activity} label="Gerenciador" hint="Gerenciador de Tarefas" onClick={onTaskmgr} iconOnly={compact || taskmgrCompact} />}
      {screen && <Item icon={MonitorUp} label={screen.label} hint={screen.title} onClick={screen.onClick} />}
      {onCenter && <Item icon={LocateFixed} label="Voltar pro centro" onClick={onCenter} iconOnly={compact} />}
      {onLayout && <Item icon={docked ? PanelTop : PanelBottom} label={docked ? 'Virar notch' : 'Virar dock'} onClick={onLayout} iconOnly={compact} />}
      {onThin && <Item icon={Minus} label={thin ? 'Modo normal' : 'Modo fino'} hint={thin ? 'Modo fino ligado: voltar ao notch normal' : 'Modo fino: só uma linha no topo'} onClick={onThin} iconOnly className={thin ? 'bg-sky-400/20 text-sky-200 hover:bg-sky-400/30' : ''} />}
      <Item icon={Power} label="Fechar notch" onClick={onQuit} iconOnly className="text-rose-300 hover:bg-rose-500/20" />
    </div>
  )
}

function Item({ icon: Icon, label, hint, onClick, className = '', iconOnly = false }: { icon: LucideIcon; label: string; hint?: string; onClick: () => void; className?: string; iconOnly?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint ?? (iconOnly ? label : undefined)}
      aria-label={label}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white/[0.07] text-[12.5px] font-semibold text-white/85 transition hover:bg-white/[0.14] hover:text-white active:scale-95 ${iconOnly ? 'w-8 justify-center' : 'px-3'} ${className}`}
    >
      <Icon size={14} />
      {!iconOnly && label}
    </button>
  )
}
