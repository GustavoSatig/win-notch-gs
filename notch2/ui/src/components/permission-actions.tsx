import { AppWindow, Check, CheckCheck, Pencil, ShieldAlert, SquareTerminal, X } from 'lucide-react'
import type { MouseEvent } from 'react'
import { HoldButton } from './hold-button'
import { ASK_KEY_NAMES } from '../lib/ask-keys'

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
  /** com isto aparece o "Sempre" (não perguntar mais nesta sessão): abre a linha de confirmação. Nunca junto com `danger` */
  onAlways?: () => void
  /** a linha do "Sempre" está aberta: o botão fica marcado */
  alwaysOpen?: boolean
  /** comando que parece perigoso: no lugar do Permitir entra o botão de segurar (só com `onHold`, que só o notch do PC passa). Sem `onHold` não há como permitir (celular) */
  danger?: boolean
  onHold?: () => void
  /** muda quando o pedido muda: o botão de segurar zera */
  holdKey?: string
  /** quais atalhos de teclado valem agora (Ctrl+Alt+Enter permite, Ctrl+Alt+Backspace nega): a dica aparece no botão e no balão dele */
  keyHints?: { allow: boolean; deny: boolean }
}

// A dica da tecla dentro do botão: só aparece com o atalho valendo
function KeyHint({ symbol, tone }: { symbol: string; tone: 'allow' | 'deny' }) {
  return (
    <kbd
      aria-hidden
      data-key-hint={tone}
      className={`ml-0.5 rounded px-1 font-sans text-[11px] leading-[14px] font-semibold ${tone === 'allow' ? 'bg-emerald-950/20 text-emerald-950/75' : 'bg-white/10 text-rose-200/80'}`}
    >
      {symbol}
    </kbd>
  )
}

// Botões do pedido de permissão: Permitir / Negar (com o lápis do motivo) / responder no terminal
export function PermissionActions({ onDecide, size = 'md', where = 'terminal', onReason, reasonOpen = false, onAlways, alwaysOpen = false, danger = false, onHold, holdKey, keyHints }: PermissionActionsProps) {
  const pad = size === 'sm' ? 'h-7 px-3 text-[12px]' : 'h-8 px-3.5 text-[12.5px]'
  const click = (decision: PermissionDecision | 'reason') => (event: MouseEvent) => {
    event.stopPropagation()
    if (decision === 'reason') onReason?.()
    else onDecide(decision)   // (o Permitir de um comando perigoso é o HoldButton, que não passa por aqui)
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {danger ? (
        onHold && (
          <HoldButton key={holdKey} size={size} label="Segure para permitir este comando" onHold={onHold}>
            <ShieldAlert size={14} strokeWidth={2.4} />
            Segure para permitir
          </HoldButton>
        )
      ) : (
        <button
          type="button"
          title={keyHints?.allow ? `Permitir (${ASK_KEY_NAMES.allow})` : undefined}
          aria-keyshortcuts={keyHints?.allow ? 'Control+Alt+Enter' : undefined}
          onClick={click('permitir')}
          className={`${pad} flex items-center gap-1.5 rounded-full bg-emerald-400 font-semibold text-emerald-950 transition hover:bg-emerald-300 active:scale-95`}
        >
          <Check size={14} strokeWidth={2.6} />
          Permitir
          {keyHints?.allow && <KeyHint symbol="↵" tone="allow" />}
        </button>
      )}
      {onAlways && !danger && (
        <button
          type="button"
          title="Permitir e não perguntar mais nesta sessão"
          aria-pressed={alwaysOpen}
          onClick={(event) => {
            event.stopPropagation()
            onAlways()
          }}
          className={`${pad} flex items-center gap-1.5 rounded-full font-semibold transition active:scale-95 ${alwaysOpen ? 'bg-emerald-400/25 text-emerald-200 shadow-[inset_0_0_0_1px_rgb(52_211_153/0.6)]' : 'bg-white/[0.08] text-emerald-200 hover:bg-emerald-400/20'}`}
        >
          <CheckCheck size={14} strokeWidth={2.4} />
          Sempre
        </button>
      )}
      <button
        type="button"
        title={keyHints?.deny ? `Negar (${ASK_KEY_NAMES.deny})` : undefined}
        aria-keyshortcuts={keyHints?.deny ? 'Control+Alt+Backspace' : undefined}
        onClick={click('negar')}
        className={`${pad} flex items-center gap-1.5 rounded-full bg-white/[0.08] font-semibold text-rose-300 transition hover:bg-rose-500/20 active:scale-95`}
      >
        <X size={14} strokeWidth={2.6} />
        Negar
        {keyHints?.deny && <KeyHint symbol="⌫" tone="deny" />}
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
