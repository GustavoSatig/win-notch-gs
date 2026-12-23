import { AppWindow, Check, ExternalLink, MessageSquareDiff, SquareTerminal } from 'lucide-react'
import type { MouseEvent } from 'react'
import { AskText } from './ask-text'
import { ChatAnswerText } from './chat-message'
import type { PermissionRequest } from '../lib/claude'
import { agentPrefix } from '../lib/agents'
import { planAppReason, planMode, planNeedsApp, planTextMaxHeight } from '../lib/ask'

// O plano do Claude (ExitPlanMode) para ler e decidir: Aprovar, Pedir mudança (negar com o texto do que mudar) ou responder no Claude.
// Plano que o notch não aprova (cortado em 20.000 caracteres, ou origem ainda não conferida): "Abrir para aprovar" solta o pedido e traz a janela.
// Sem o texto do plano (espelho do celular, hook de outra versão): só "plano pronto" e o caminho para o Claude

interface PlanReviewProps {
  request: PermissionRequest & { plan: NonNullable<PermissionRequest['plan']> }
  /** card do painel: o texto ocupa o que sobra (flex); no aviso do notch ele tem altura máxima própria (cardMax) e o card cresce até o teto */
  compact?: boolean
  /** teto de altura do aviso do notch (px): divide o que sobra entre o texto e o campo */
  cardMax?: number
  /** o campo "o que mudar" está aberto */
  reasonOpen?: boolean
  onApprove: () => void
  onRequestChange: (text: string) => void
  onOpenReason?: () => void
  onCloseReason?: () => void
  /** "Abrir para aprovar": solta o pedido e traz a janela do projeto (ausente = não oferece) */
  onOpenApp?: () => void
  onTerminal: () => void
  /** campo de texto só com o hook que aceita (request.writable) e quando quem desenha sabe tratar a digitação */
  onTyping?: (typing: boolean) => void
}

const stop = (event: MouseEvent) => event.stopPropagation()

export function PlanReview({ request, compact = false, cardMax = 360, reasonOpen = false, onApprove, onRequestChange, onOpenReason, onCloseReason, onOpenApp, onTerminal, onTyping }: PlanReviewProps) {
  const plan = request.plan
  const reading = planMode(plan) === 'review'
  const desktop = request.origin === 'desktop'
  const canChange = reading && request.writable && Boolean(onTyping && onOpenReason && onCloseReason)
  const needsApp = planNeedsApp(plan)
  const where = desktop ? 'Responder no Claude Desktop' : 'Responder no terminal'
  const button = 'flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold transition active:scale-95'

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${compact ? 'h-full min-h-0' : ''}`} onClick={stop} data-plan>
      <p className="truncate text-[11.5px] text-white/50">
        <span className="font-semibold text-sky-300">{request.project}</span>
        {request.agent && <span className="text-violet-300"> · {agentPrefix(request.agent)}</span>}
        <span> · </span>
        <span className="font-semibold text-white/80">Plano pronto para revisar</span>
        {request.topic && <span className="text-white/40"> · {request.topic}</span>}
      </p>

      {reading ? (
        <div
          className="notch-scroll min-h-0 overflow-y-auto rounded-xl bg-black/30 px-3 py-2 text-[12.5px] leading-relaxed text-white/85 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.05)]"
          style={compact ? { flex: '1 1 0' } : { maxHeight: planTextMaxHeight(cardMax, reasonOpen) }}
          data-plan-text
        >
          <ChatAnswerText text={plan.text} />
        </div>
      ) : (
        <p className="rounded-xl bg-black/30 px-3 py-2 text-[12.5px] text-white/70" data-plan-empty>
          {onOpenApp ? 'O texto do plano não chegou aqui. Abra no Claude para ler e aprovar.' : 'Plano pronto. Leia e responda no PC.'}
        </p>
      )}

      {reading && needsApp && (
        <p className="text-[11.5px] leading-snug text-amber-200/90" data-plan-app>
          {planAppReason(plan)}
        </p>
      )}

      {reasonOpen && canChange && onTyping && onCloseReason && (
        <AskText label="O que mudar no plano" placeholder="Diga o que mudar no plano" submitLabel="Pedir mudança" tone="sky" onTyping={onTyping} onCancel={onCloseReason} onSubmit={onRequestChange} />
      )}

      <div className="flex shrink-0 items-center gap-1.5">
        {reading && !needsApp && (
          <button type="button" onClick={(event) => { stop(event); onApprove() }} className={`${button} bg-emerald-400 text-emerald-950 hover:bg-emerald-300`}>
            <Check size={14} strokeWidth={2.6} />
            Aprovar
          </button>
        )}
        {(needsApp || !reading) && onOpenApp && (
          <button type="button" onClick={(event) => { stop(event); onOpenApp() }} className={`${button} bg-emerald-400 text-emerald-950 hover:bg-emerald-300`}>
            <ExternalLink size={14} strokeWidth={2.4} />
            {reading ? 'Abrir para aprovar' : 'Abrir no Claude'}
          </button>
        )}
        {canChange && onOpenReason && (
          <button
            type="button"
            aria-pressed={reasonOpen}
            onClick={(event) => { stop(event); if (reasonOpen) onCloseReason?.(); else onOpenReason() }}
            className={`${button} ${reasonOpen ? 'bg-sky-400/25 text-sky-200 shadow-[inset_0_0_0_1px_rgb(56_189_248/0.6)]' : 'bg-white/[0.08] text-sky-200 hover:bg-sky-400/20'}`}
          >
            <MessageSquareDiff size={14} />
            Pedir mudança
          </button>
        )}
        <button
          type="button"
          title={where}
          aria-label={where}
          onClick={(event) => { stop(event); onTerminal() }}
          className="ml-auto grid size-8 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white active:scale-95"
        >
          {desktop ? <AppWindow size={15} /> : <SquareTerminal size={15} />}
        </button>
      </div>
    </div>
  )
}
