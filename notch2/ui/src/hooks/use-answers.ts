import { useCallback, useState } from 'react'
import type { PermissionDecision } from '../components/permission-actions'
import { hideDesktopMirrors, HANDOFF_TTL_MS, isDesktopAppRequest, questionKeys, type HandedOff } from '../lib/claude-origin'
import type { PermissionRequest, QuestionAnswers } from '../lib/claude'
import { send } from '../lib/bridge'
import { alwaysMessage, answerMessage, decisionMessage } from '../lib/ask'

/** Resposta ao pedido: Permitir, Negar (com o motivo, se houver), terminal */
export type DecideFn = (request: PermissionRequest, decision: PermissionDecision, message?: string) => void
/** Resposta de uma pergunta: `free` = as perguntas cuja resposta é texto livre */
export type AnswerFn = (request: PermissionRequest, answers: QuestionAnswers, free?: string[]) => void

// Pedidos de permissão e perguntas do Claude: os já respondidos somem da lista e as perguntas mandadas "Responder no app" não voltam
export function useAnswers(allRequests: PermissionRequest[], tick: number) {
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set())
  // Perguntas mandadas "Responder no app": o card lido do app com os mesmos rótulos não aparece de novo (10 min)
  const [handedOff, setHandedOff] = useState<HandedOff[]>([])
  const requests = hideDesktopMirrors(allRequests, handedOff, tick).filter((r) => !answered.has(r.id))

  const decide = useCallback<DecideFn>((request, decision, message) => {
    send(decisionMessage(request, decision, message)) // o motivo só vai com Negar e se o hook aceita (formato 2); o host confere de novo
    // "Responder no app" (pergunta de um hook do Claude Desktop): traz o app e lembra a pergunta, para o card lido pela UIA não duplicar
    if (decision === 'terminal' && request.origin === 'desktop' && !isDesktopAppRequest(request.id)) {
      send({ type: 'focus', project: request.project, origin: 'desktop' })
      const keys = questionKeys(request.questions)
      if (keys.length) setHandedOff((prev) => [...prev.filter((h) => Date.now() - h.at < HANDOFF_TTL_MS), { keys, at: Date.now() }])
    }
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  const answer = useCallback<AnswerFn>((request, answers, free) => {
    send(answerMessage(request, answers, free))
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  // "Sempre": permite e o hook grava, só nesta sessão, as regras que ele guardou (a regra não passa por aqui)
  const always = useCallback((request: PermissionRequest) => {
    send(alwaysMessage(request))
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  // "Abrir para aprovar" (plano que o notch não aprova): solta o pedido (o Claude pergunta no lugar dele) e traz a janela do projeto
  const open = useCallback((request: PermissionRequest) => {
    send({ type: 'permission', id: request.id, decision: 'terminal' })
    send({ type: 'focus', project: request.project, origin: request.origin })
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  return { requests, decide, answer, open, always }
}
