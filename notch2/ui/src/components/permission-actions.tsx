import { AppWindow, Check, Pencil, SquareTerminal, X } from 'lucide-react'
import type { MouseEvent } from 'react'

export type PermissionDecision = 'permitir' | 'negar' | 'terminal'

interface PermissionActionsProps {
  onDecide: (decision: PermissionDecision) => void
  size?: 'sm' | 'md'
  /** onde o botão de fora manda responder: terminal (padrão) ou o app Claude Desktop */
  where?: 'terminal' | 'app'
  /** com isto aparece o lápis do Negar: abre o campo "Diga o motivo" (só quando o hook aceita texto) */
  onReason?: () => void
  /** o campo do motivo está aberto: o lápis fica marcado */
  reasonOpen?: boolean
}

// Botões do pedido de permissão: Permitir / Negar (com o lápis do motivo) / responder no terminal
export function PermissionActions({ onDecide, size = 'md', where = 'terminal', onReason, reasonOpen = false }: PermissionActionsProps) {
  const pad = size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[12.5px]'
  const click = (decision: PermissionDecision | 'reason') => (event: MouseEvent) => {
    event.stopPropagation()
    if (decision === 'reason') onReason?.()
    else onDecide(decision)
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button
        type="button"
        onClick={click('permitir')}
        className={`${pad} flex items-center gap-1.5 rounded-full bg-emerald-400 font-semibold text-emerald-950 transition hover:bg-emerald-300 active:scale-95`}
      >
        <Check size={14} strokeWidth={2.6} />
        Permitir
      </button>
      <button
        type="button"
        onClick={click('negar')}
        className={`${pad} flex items-center gap-1.5 rounded-full bg-white/[0.08] font-semibold text-rose-300 transition hover:bg-rose-500/20 active:scale-95`}
      >
        <X size={14} strokeWidth={2.6} />
        Negar
      </button>
      {onReason && (
        <button
          type="button"
          title="Negar e dizer o motivo"
          aria-label="Negar e dizer o motivo"
          aria-pressed={reasonOpen}
          onClick={click('reason')}
          className={`${size === 'sm' ? 'size-7' : 'size-8'} grid place-items-center rounded-full transition active:scale-95 ${reasonOpen ? 'bg-rose-500/20 text-rose-300' : 'text-white/45 hover:bg-white/10 hover:text-white'}`}
        >
          <Pencil size={13} />
        </button>
      )}
      <button
        type="button"
        title={where === 'app' ? 'Responder no Claude Desktop' : 'Responder no terminal'}
        onClick={click('terminal')}
        className={`${size === 'sm' ? 'size-7' : 'size-8'} grid place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white active:scale-95`}
      >
        {where === 'app' ? <AppWindow size={15} /> : <SquareTerminal size={15} />}
      </button>
    </div>
  )
}
