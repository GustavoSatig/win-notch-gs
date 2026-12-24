import { createElement, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AppWindow, Battery, Bell, Bot, CalendarDays, Cat, ChevronUp, Clock, Cpu, Gauge, Hourglass, Layers, LayoutGrid, ListOrdered, Lock, MoreHorizontal, Music, PanelBottom, Wifi, type LucideIcon } from 'lucide-react'
import type { SettingId } from '../lib/settings-pages'
import type { ItemId } from '../lib/surface-items'

// Os ícones do lucide por nome (lib/surface-items.ts guarda só o nome, para o arquivo ficar sem React)
const ICONS: Record<string, LucideIcon> = { Cat, LayoutGrid, AppWindow, Layers, ChevronUp, Clock, CalendarDays, Wifi, Music, Gauge, Hourglass, Bot, ListOrdered, Cpu, Battery, Bell, PanelBottom }

interface ItemChipProps {
  id: ItemId
  label: string
  icon: string
  /** ligado na linha em que a ficha está (em "Fora": desligado) */
  on: boolean
  /** travada: o porquê (módulo desligado ou capacidade que falta) */
  locked: string | null
  /** ligada mas escondida pela regra de não repetir: o porquê */
  note: string | null
  settingId?: SettingId
  /** o menu da ficha está aberto */
  menuOpen: boolean
  /** arrastando: o deslocamento do ponteiro */
  drag: { dx: number; dy: number } | null
  /** a ficha arrastada cairia antes desta */
  dropBefore: boolean
  /** cliques, ponteiro e teclas da ficha (o botão principal) */
  main: ButtonHTMLAttributes<HTMLButtonElement>
  /** abre o menu da ficha (o botão ⋯) */
  onMenu: (button: HTMLButtonElement) => void
}

// Uma ficha da tela "O que aparece": o nome do item e um ⋯ que abre o menu (Notch, Dock, Nos dois, Nenhum). Clicar liga ou desliga ali;
// arrastar muda de ordem ou de linha (a lógica fica em settings-items.tsx). Sem animação em loop: só a transição curta ao soltar
export function ItemChip({ id, label, icon, on, locked, note, settingId, menuOpen, drag, dropBefore, main, onMenu }: ItemChipProps) {
  const dragging = drag !== null
  const title = locked ?? note ?? label
  return (
    <div
      data-item-chip={id}
      data-setting={settingId}
      data-on={on || undefined}
      data-locked={locked ? true : undefined}
      data-drop-before={dropBefore || undefined}
      className={`relative flex h-[26px] shrink-0 items-center rounded-full text-[11.5px] font-semibold select-none ${
        locked ? 'border border-white/10 bg-white/[0.03] text-white/35' : on ? 'border border-white/15 bg-white/[0.13] text-white' : 'border border-dashed border-white/25 bg-white/[0.03] text-white/50'
      } ${dragging ? 'z-20 border-emerald-300/70 shadow-lg' : ''} before:absolute before:inset-y-0 before:-left-[5px] before:w-[2px] before:rounded-full before:bg-emerald-300 before:opacity-0 data-[drop-before=true]:before:opacity-100`}
      style={{ translate: drag ? `${drag.dx}px ${drag.dy}px` : undefined, scale: dragging ? '1.05' : undefined, transition: dragging ? 'none' : 'translate 120ms ease-out' }}
    >
      <button
        type="button"
        data-item-main={id}
        aria-pressed={on}
        aria-disabled={locked ? true : undefined}
        aria-label={`${label}: ${locked ?? (on ? 'ligado' : 'desligado')}`}
        title={title}
        className={`flex h-full min-w-0 items-center gap-1.5 rounded-full pr-0.5 pl-2.5 whitespace-nowrap transition focus-visible:ring-1 focus-visible:ring-white/50 focus-visible:outline-none ${locked ? 'cursor-not-allowed' : 'cursor-pointer enabled:hover:text-white'} ${dragging ? 'cursor-grabbing' : ''}`}
        {...main}
      >
        {locked ? <Lock size={11} className="shrink-0" /> : createElement(ICONS[icon] ?? Gauge, { size: 12, className: 'shrink-0' })}
        <span className={note ? 'line-through decoration-white/40' : undefined}>{label}</span>
      </button>
      <button
        type="button"
        aria-label={`Onde mostrar ${label}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        title="Onde mostrar"
        disabled={locked !== null}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => onMenu(event.currentTarget)}
        className="grid h-full w-[22px] shrink-0 place-items-center rounded-full text-white/45 transition enabled:hover:text-white focus-visible:ring-1 focus-visible:ring-white/50 focus-visible:outline-none disabled:opacity-0"
      >
        <MoreHorizontal size={13} />
      </button>
    </div>
  )
}

/** Chip fixo (cadeado, sem arrasto nem menu): o que o notch mostra sempre e não se esconde */
export function FixedItemChip({ label, detail, children }: { label: string; detail: string; children?: ReactNode }) {
  return (
    <div data-item-fixed className="flex h-[26px] shrink-0 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.02] px-2.5 text-[11.5px] font-semibold text-white/40" title={detail}>
      <Lock size={11} className="shrink-0" />
      <span>{label}</span>
      {children}
    </div>
  )
}
