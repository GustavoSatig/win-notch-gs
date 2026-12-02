import { Mascot } from './mascot'
import { PermissionActions, type PermissionDecision } from './permission-actions'
import { QuestionForm } from './question-form'
import type { ClaudeSession, PermissionRequest, QuestionAnswers } from '../lib/claude'

// Avisos que o notch mostra sozinho, sem abrir o painel

// Pedido de permissão: fica até você responder (aqui, no painel ou no terminal)
export function PermissionPeek({ request, onDecide, onOpen }: { request: PermissionRequest; onDecide: (d: PermissionDecision) => void; onOpen: () => void }) {
  return (
    <div className="flex h-full items-center gap-3 pr-3 pl-4" onClick={onOpen}>
      <Mascot mood="waiting" size={34} animated={false} className="shrink-0" />
      <div className="min-w-0 flex-1 cursor-pointer">
        <p className="truncate text-[11.5px] text-white/50">
          <span className="font-semibold text-sky-300">{request.project}</span> · {request.title}
        </p>
        <p className="truncate font-mono text-[12.5px] text-white/95" title={request.target}>
          {request.target}
        </p>
      </div>
      <PermissionActions onDecide={onDecide} />
    </div>
  )
}

// Pergunta do Claude (AskUserQuestion): opções para clicar; fica até responder
export function QuestionPeek({ request, onAnswer, onTerminal }: { request: PermissionRequest; onAnswer: (answers: QuestionAnswers) => void; onTerminal: () => void }) {
  return (
    <div className="flex h-full gap-3 pt-3 pr-3 pb-3.5 pl-4">
      <Mascot mood="waiting" size={34} animated={false} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <QuestionForm questions={request.questions ?? []} onAnswer={onAnswer} onTerminal={onTerminal} label={request.project} />
      </div>
    </div>
  )
}

// Terminou: aparece por alguns segundos com o resumo da resposta
export function DonePeek({ session, onOpen }: { session: ClaudeSession; onOpen: () => void }) {
  return (
    <div className="flex h-full cursor-pointer items-center gap-3 pr-5 pl-4" onClick={onOpen}>
      <Mascot mood="done" size={32} animated={false} className="shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] font-semibold text-white">
          {session.project} <span className="font-normal text-emerald-300">terminou</span>
        </p>
        <p className="truncate text-[11.5px] text-white/55">{session.summary || 'Resposta pronta.'}</p>
      </div>
    </div>
  )
}
