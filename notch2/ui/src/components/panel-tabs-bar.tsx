import { useId, useState } from 'react'
import { Briefcase, LayoutGrid, ListOrdered, MessageCircle, SlidersHorizontal, Sparkles, type LucideIcon } from 'lucide-react'
import { LayoutGroup, motion } from 'motion/react'
import type { Tab } from '../lib/panel-tabs'
import { dotTransition } from '../lib/motion'
import { useMotionLevel } from '../hooks/use-motion-level'
import { useLook } from '../hooks/use-look'

// Ícone de cada aba (o nome fica no espaço ao lado, que mostra a aba sob o mouse ou a ativa)
const ICON: Record<Tab, LucideIcon> = { now: Sparkles, queue: ListOrdered, work: Briefcase, device: SlidersHorizontal, apps: LayoutGrid, chat: MessageCircle }

/** Célula de cada aba (px): 6 × 38 = 228 */
export const TAB_CELL_W = 38
/** Espaço do nome ao lado das abas (px): fixo, para nada pular quando o nome troca */
export const TAB_LABEL_W = 72

export interface PanelTabsBarProps {
  tabs: { id: Tab; label: string }[]
  /** aba ativa (o ponto fica nela) */
  activeTab: Tab
  /** nenhuma aba à vista (Ajustes, Avisos ou Janelas por cima): sem ponto e sem aba "acesa" */
  covered: boolean
  onPick: (tab: Tab) => void
  /** itens na Fila (selo no ícone) */
  queueCount: number
  /** ponto do Trabalho (build ou container com algo a dizer) */
  workDot: { color: string; label: string } | null
  /** resposta nova no Chat */
  chatUnread: boolean
}

// Barra de abas do painel: só ícones, ponto embaixo da ativa e o nome num espaço fixo à direita.
// O nome continua em `title`, `aria-label` e num texto só para leitor de tela: cenas, testes e leitor de tela acham a aba por eles
export function PanelTabsBar({ tabs, activeTab, covered, onPick, queueCount, workDot, chatUnread }: PanelTabsBarProps) {
  const level = useMotionLevel()
  const text = useLook().tabs === 'text' // Ajustes › Aparência › Estilo › Abas: nome em cada aba, sem o espaço do nome ao lado
  const group = useId()
  const [hovered, setHovered] = useState<Tab | null>(null)
  const shown = tabs.find((t) => t.id === (hovered ?? (covered ? null : activeTab)))
  return (
    <div className="flex items-center gap-1.5">
      <LayoutGroup id={group}>
        <nav className="flex rounded-full bg-white/[0.05]" onPointerLeave={() => setHovered(null)}>
          {tabs.map((t) => {
            const Icon = ICON[t.id]
            const active = activeTab === t.id && !covered
            return (
              <button
                key={t.id}
                type="button"
                data-tab={t.id}
                title={t.label}
                aria-label={t.label}
                aria-current={active ? 'true' : undefined}
                onClick={() => onPick(t.id)}
                onPointerEnter={() => setHovered(t.id)}
                onFocus={() => setHovered(t.id)}
                onBlur={() => setHovered(null)}
                style={text ? undefined : { width: TAB_CELL_W }}
                className={`relative grid h-7 place-items-center rounded-full transition-colors ${text ? 'px-3' : ''} focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none ${
                  active ? 'text-white' : 'text-white/45 hover:bg-white/[0.07] hover:text-white/85'
                }`}
              >
                {text ? (
                  <span className="text-[12px] font-semibold">{t.label}</span>
                ) : (
                  <>
                    <Icon size={16} strokeWidth={active ? 2.2 : 1.9} aria-hidden />
                    <span className="sr-only">{t.label}</span>
                  </>
                )}
                {t.id === 'queue' && queueCount > 0 && (
                  <span aria-label={`${queueCount} na fila`} className="absolute top-0 right-0.5 grid h-[13px] min-w-[13px] place-items-center rounded-full bg-white/[0.18] px-[3px] text-[9px] leading-none font-semibold text-white/80 tabular-nums">
                    {queueCount > 99 ? '99+' : queueCount}
                  </span>
                )}
                {t.id === 'work' && workDot && <span aria-label={workDot.label} className={`absolute top-[3px] right-[7px] size-[7px] rounded-full ring-2 ring-[color:var(--bg-mid,#0d0d12)] ${workDot.color}`} />}
                {t.id === 'chat' && chatUnread && <span aria-label="resposta nova" className="absolute top-[3px] right-[7px] size-[7px] rounded-full bg-sky-300 ring-2 ring-[color:var(--bg-mid,#0d0d12)]" />}
                {active && <motion.span layoutId="tab-dot" data-tab-dot transition={dotTransition[level]} className="absolute bottom-[1px] left-1/2 -ml-[2px] size-1 rounded-full bg-[var(--accent,#fff)]" />}
              </button>
            )
          })}
        </nav>
      </LayoutGroup>
      {!text && (
        <span data-tab-label aria-hidden style={{ width: TAB_LABEL_W }} className="truncate text-[12px] font-semibold text-white/70">
          {shown?.label ?? ''}
        </span>
      )}
    </div>
  )
}
