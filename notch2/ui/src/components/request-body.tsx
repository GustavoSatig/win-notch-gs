import { DiffView } from './diff-view'
import { AskText } from './ask-text'
import { PermissionActions } from './permission-actions'
import { PlanReview } from './plan-review'
import { QuestionForm } from './question-form'
import { QueueAskActions } from './queue-ask'
import { agentPrefix } from '../lib/agents'
import { canWriteAsk } from '../lib/ask'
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
}

// O corpo de um pedido do Claude dentro do card do painel: pergunta, fila, plano ou permissão (o comando, o diff e os botões).
// O aviso do notch (peeks.tsx) desenha as mesmas coisas em outro formato
export function RequestBody({ request, onDecide, onAnswer, onOpen, onTyping }: RequestBodyProps) {
  const extra = useAskExtra(request.id)
  const where = request.origin === 'desktop' ? 'app' : 'terminal'
  const typing = onTyping && canWriteAsk(request) ? onTyping : undefined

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
  return (
    <div className="flex h-full flex-col gap-2">
      <p className="text-[12px] text-white/60">
        {request.agent && <span className="font-semibold text-violet-300">{agentPrefix(request.agent)} · </span>}
        {request.title}
      </p>
      {request.diff ? <DiffView file={request.target} diff={request.diff} /> : <p className="line-clamp-2 font-mono text-[12px] break-all text-white/90">{request.target}</p>}
      <div className="mt-auto flex flex-col gap-1.5">
        {extra.reasonOpen && typing && (
          <AskText label="Motivo" placeholder="Diga o motivo" submitLabel="Negar com o motivo" tone="rose" onTyping={typing} onCancel={extra.closeReason} onSubmit={(text) => onDecide(request, 'negar', text)} />
        )}
        <PermissionActions size="sm" where={where} onDecide={(decision) => onDecide(request, decision)} onReason={typing ? extra.openReason : undefined} reasonOpen={extra.reasonOpen} />
      </div>
    </div>
  )
}
