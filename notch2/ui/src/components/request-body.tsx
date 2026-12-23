import { ShieldAlert } from 'lucide-react'
import { AlwaysRow } from './always-row'
import { DiffView } from './diff-view'
import { AskText } from './ask-text'
import { PermissionActions } from './permission-actions'
import { PlanReview } from './plan-review'
import { QuestionForm } from './question-form'
import { QueueAskActions } from './queue-ask'
import { agentPrefix } from '../lib/agents'
import { alwaysText, canAlways, canWriteAsk, dangerText, fullTargetText, isDangerous } from '../lib/ask'
import { useAskExtra } from '../hooks/use-ask-extra'
import type { AnswerFn, DecideFn } from '../hooks/use-answers'
import type { PermissionRequest } from '../lib/claude'

interface RequestBodyProps {
  request: PermissionRequest
  onDecide: DecideFn
  onAnswer: AnswerFn
  /** "Abrir para aprovar" (plano): solta o pedido e traz a janela do projeto. Ausente (celular): o plano só mostra o caminho para o Claude */
  onOpen?: (request: PermissionRequest) => void
  /** liga os campos de texto (motivo ao negar, o que mudar no plano, "Outra resposta"). Só o notch do PC passa: o celular nunca manda texto */
  onTyping?: (typing: boolean) => void
  /** "Sempre" (não perguntar mais nesta sessão) confirmado. Só o notch do PC passa: o celular nunca manda regra */
  onAlways?: (request: PermissionRequest) => void
}

// O corpo de um pedido do Claude dentro do card do painel: pergunta, fila, plano ou permissão (o comando, o diff e os botões).
// O aviso do notch (peeks.tsx) desenha as mesmas coisas em outro formato
export function RequestBody({ request, onDecide, onAnswer, onOpen, onTyping, onAlways }: RequestBodyProps) {
  const extra = useAskExtra(request.id)
  const where = request.origin === 'desktop' ? 'app' : 'terminal'
  const typing = onTyping && canWriteAsk(request) ? onTyping : undefined
  // Só o notch do PC passa onTyping: o celular espelha sem texto, sem "Sempre" e sem permitir comando perigoso (só Negar e terminal)
  const local = Boolean(onTyping)

  if (request.questions) {
    return <QuestionForm key={request.id} compact where={where} questions={request.questions} onAnswer={(a, free) => onAnswer(request, a, free)} onTerminal={() => onDecide(request, 'terminal')} onTyping={typing} />
  }
  if (request.plan) {
    return (
      <PlanReview
        key={request.id}
        compact
        request={{ ...request, plan: request.plan }}
        reasonOpen={extra.reasonOpen}
        onApprove={() => onDecide(request, 'permitir')}
        onRequestChange={(text) => onDecide(request, 'negar', text)}
        onOpenReason={extra.openReason}
        onCloseReason={extra.closeReason}
        onOpenApp={onOpen ? () => onOpen(request) : undefined}
        onTerminal={() => onDecide(request, 'terminal')}
        onTyping={typing}
      />
    )
  }
  if (request.queue) {
    return (
      <div className="flex h-full flex-col gap-2">
        <p className="text-[12px] text-white/60">Terminou. {request.title}</p>
        <p className="line-clamp-3 text-[12.5px] break-words text-white/90">{request.target}</p>
        <div className="mt-auto">
          <QueueAskActions size="sm" onAnswer={(yes) => onDecide(request, yes ? 'permitir' : 'negar')} />
        </div>
      </div>
    )
  }
  const danger = isDangerous(request)
  const alwaysOn = local && Boolean(onAlways) && canAlways(request)
  const full = fullTargetText(request)
  return (
    <div className="flex h-full flex-col gap-2" data-danger={danger ? '' : undefined}>
      <p className="text-[12px] text-white/60">
        {request.agent && <span className="font-semibold text-violet-300">{agentPrefix(request.agent)} · </span>}
        {request.title}
      </p>
      {danger && (
        <p className="flex items-start gap-1.5 text-[12px] font-semibold text-rose-300" data-danger-note>
          <ShieldAlert size={14} className="mt-px shrink-0" />
          <span>
            {dangerText(request)}
            {!local && <span className="font-normal text-rose-200/80"> · só dá para permitir no PC</span>}
          </span>
        </p>
      )}
      {request.diff ? (
        <DiffView file={request.target} diff={request.diff} />
      ) : request.cut ? (
        <div className="min-h-0">
          <pre className={`notch-scroll max-h-24 overflow-y-auto font-mono text-[12px] break-all whitespace-pre-wrap ${danger ? 'text-rose-100' : 'text-white/90'}`} data-full-target>
            {full}
          </pre>
          {request.fullTarget ? null : <p className="mt-0.5 text-[11.5px] text-amber-200/90">Comando cortado · o texto inteiro está no PC</p>}
        </div>
      ) : (
        <p className={`line-clamp-2 font-mono text-[12px] break-all ${danger ? 'text-rose-100' : 'text-white/90'}`}>{request.target}</p>
      )}
      <div className="mt-auto flex flex-col gap-1.5">
        {extra.reasonOpen && typing && (
          <AskText label="Motivo" placeholder="Diga o motivo" submitLabel="Negar com o motivo" tone="rose" onTyping={typing} onCancel={extra.closeReason} onSubmit={(text) => onDecide(request, 'negar', text)} />
        )}
        {extra.alwaysOpen && alwaysOn && onAlways && <AlwaysRow rules={alwaysText(request)} onConfirm={() => onAlways(request)} onBack={extra.closeAlways} />}
        <PermissionActions
          size="sm"
          where={where}
          danger={danger}
          holdKey={request.id}
          onHold={danger && local ? () => onDecide(request, 'permitir') : undefined}
          onDecide={(decision) => onDecide(request, decision)}
          onReason={typing ? extra.openReason : undefined}
          reasonOpen={extra.reasonOpen}
          onAlways={alwaysOn ? (extra.alwaysOpen ? extra.closeAlways : extra.openAlways) : undefined}
          alwaysOpen={extra.alwaysOpen}
        />
      </div>
    </div>
  )
}
