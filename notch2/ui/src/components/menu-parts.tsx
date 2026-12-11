import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { MENU_DANGER, MENU_HEADER_H, MENU_ROW_H } from '../lib/menu-confirm'

// Peças comuns dos menus do notch (energia, app do dock, bandeja): mesmo cabeçalho, mesma linha, mesmo perigo

interface MenuHeaderProps {
  icon: ReactNode
  title: string
  /** texto pequeno à direita (contagem, janelas) */
  hint?: string
  /** botão pequeno antes do hint (ex.: notificações do app) */
  extra?: ReactNode
}

export function MenuHeader({ icon, title, hint, extra }: MenuHeaderProps) {
  return (
    <div className="flex shrink-0 items-center gap-2 px-1.5" style={{ height: MENU_HEADER_H }}>
      <span className="grid shrink-0 place-items-center text-white/55">{icon}</span>
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">{title}</span>
      {extra}
      {hint && <span className="shrink-0 text-[10.5px] text-white/40 tabular-nums">{hint}</span>}
    </div>
  )
}

interface MenuRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon?: ReactNode
  label: string
  /** item armado (esperando o 2º clique) ou ação perigosa: cor única de perigo */
  danger?: boolean
  /** realce do teclado */
  active?: boolean
}

export function MenuRow({ icon, label, danger, active, className = '', ...rest }: MenuRowProps) {
  return (
    <button
      type="button"
      role="menuitem"
      {...rest}
      className={`flex shrink-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-[12px] whitespace-nowrap transition disabled:opacity-40 ${
        danger ? `${MENU_DANGER} font-semibold` : active ? 'bg-white/10 text-white' : 'text-white/85 hover:bg-white/10 hover:text-white'
      } ${className}`}
      style={{ height: MENU_ROW_H }}
    >
      {icon && <span className={`grid shrink-0 place-items-center ${danger ? 'text-red-300' : 'text-white/55'}`}>{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  )
}
