import { useCan } from '../hooks/use-capabilities'
import { BellOff, Gamepad2, LocateFixed, Minus, MonitorUp, PanelBottom, PanelTop, Power, Timer, type LucideIcon } from 'lucide-react'

interface QuickMenuProps {
  game: boolean
  /** o que roda agora (foco, pausa ou nada) e a duração do foco escolhida nos Ajustes */
  focusPhase: 'work' | 'break' | null
  focusMinutes: number
  onGame: () => void
  onFocus: () => void
  /** abre o menu "Desligar e mais" (energia, atalhos e notch; fechar o notch fica dentro dele, com dois cliques) */
  onPower: () => void
  /** só quando o notch foi arrastado para fora do centro do topo */
  onCenter?: () => void
  /** está no Modo Dock (o item vira "Virar notch") */
  docked?: boolean
  /** em "Os dois": a janela em que o menu abriu; o item vira "Só o notch" ou "Só o dock" (fica só ela) */
  layoutAt?: 'notch' | 'dock'
  /** troca o modo (Notch ↔ Dock) */
  onLayout?: () => void
  /** Modo fino ligado (o item vira "Modo normal") */
  thin?: boolean
  /** liga e desliga o Modo fino (só ícone: a largura do menu conta com ele em quickMenuWidth) */
  onThin?: () => void
  /** silêncio manual ligado (o item fica azul) e o clique que liga por 1 hora ou desliga (só ícone: a largura do menu conta com ele em quickMenuWidth) */
  silent?: boolean
  onSilence?: () => void
  /** só com mais de uma tela: manda o notch para a próxima (com ele, "centro" e "virar" viram só ícone para caber) */
  screen?: { label: string; title: string; onClick: () => void }
}

// Menu do botão direito: atalhos rápidos; o ⏻ abre "Desligar e mais" (fechar o notch fica lá dentro e em Ajustes › Sobre)
export function QuickMenu({ game, focusPhase, focusMinutes, onGame, onFocus, onPower, onCenter, docked = false, layoutAt, onLayout, thin = false, onThin, silent = false, onSilence, screen }: QuickMenuProps) {
  const compact = Boolean(screen)
  const canGame = useCan('gameMode') // o Modo Jogo usa scripts do Windows; ligado por fora (pacote Jogos desligado) o item fica, para dar como sair
  return (
    <div className="flex h-full items-center justify-center gap-1.5 px-3">
      {(canGame || game) && <Item icon={Gamepad2} label={game ? 'Modo Jogo ligado' : 'Modo Jogo'} onClick={onGame} className={game ? 'bg-emerald-400/20 text-emerald-300 hover:bg-emerald-400/30' : ''} />}
      <Item
        icon={Timer}
        label={focusPhase === 'break' ? 'Parar pausa' : focusPhase ? 'Parar foco' : `Foco ${focusMinutes} min`}
        onClick={onFocus}
        className={focusPhase ? 'bg-amber-400/20 text-amber-200 hover:bg-amber-400/30' : ''}
      />
      {screen && <Item icon={MonitorUp} label={screen.label} hint={screen.title} onClick={screen.onClick} />}
      {onCenter && <Item icon={LocateFixed} label="Voltar pro centro" onClick={onCenter} iconOnly={compact} />}
      {onLayout && (
        <Item
          icon={layoutAt ? (layoutAt === 'dock' ? PanelBottom : PanelTop) : docked ? PanelTop : PanelBottom}
          label={layoutAt ? (layoutAt === 'dock' ? 'Só o dock' : 'Só o notch') : docked ? 'Virar notch' : 'Virar dock'}
          hint={layoutAt ? (layoutAt === 'dock' ? 'Fecha o notch e deixa só o dock' : 'Fecha o dock e deixa só o notch') : undefined}
          onClick={onLayout}
          iconOnly={compact}
        />
      )}
      {onSilence && <Item icon={BellOff} label={silent ? 'Desligar o silêncio' : 'Silêncio por 1 hora'} hint={silent ? 'Silêncio ligado: clique para desligar' : 'Cala o som e os avisos do notch por 1 hora'} onClick={onSilence} iconOnly className={silent ? 'bg-sky-400/20 text-sky-200 hover:bg-sky-400/30' : ''} />}
      {onThin && <Item icon={Minus} label={thin ? 'Modo normal' : 'Modo fino'} hint={thin ? 'Modo fino ligado: voltar ao notch normal' : 'Modo fino: só uma linha no topo'} onClick={onThin} iconOnly className={thin ? 'bg-sky-400/20 text-sky-200 hover:bg-sky-400/30' : ''} />}
      <Item icon={Power} label="Desligar e mais" hint="Bloquear, suspender, reiniciar, desligar e o notch" onClick={onPower} iconOnly />
    </div>
  )
}

// Item ligado traz as cores dele no `className` e substitui as neutras (as duas juntas empatam e a ordem do CSS deixaria a neutra ganhar: o realce nunca aparecia)
const NEUTRAL = 'bg-white/[0.07] text-white/85 hover:bg-white/[0.14] hover:text-white'

function Item({ icon: Icon, label, hint, onClick, className = '', iconOnly = false }: { icon: LucideIcon; label: string; hint?: string; onClick: () => void; className?: string; iconOnly?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint ?? (iconOnly ? label : undefined)}
      aria-label={label}
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full text-[12.5px] font-semibold transition active:scale-95 ${iconOnly ? 'w-8 justify-center' : 'px-3'} ${className || NEUTRAL}`}
    >
      <Icon size={14} />
      {!iconOnly && label}
    </button>
  )
}
