import { useCallback, useState } from 'react'
import type { PermissionDecision } from '../components/permission-actions'
import { hideDesktopMirrors, HANDOFF_TTL_MS, isDesktopAppRequest, questionKeys, type HandedOff } from '../lib/claude-origin'
import type { PermissionRequest, QuestionAnswers } from '../lib/claude'
import { send } from '../lib/bridge'

// Pedidos de permissão e perguntas do Claude: os já respondidos somem da lista e as perguntas mandadas "Responder no app" não voltam
export function useAnswers(allRequests: PermissionRequest[], tick: number) {
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set())
  // Perguntas mandadas "Responder no app": o card lido do app com os mesmos rótulos não aparece de novo (10 min)
  const [handedOff, setHandedOff] = useState<HandedOff[]>([])
  const requests = hideDesktopMirrors(allRequests, handedOff, tick).filter((r) => !answered.has(r.id))

  const decide = useCallback((request: PermissionRequest, decision: PermissionDecision) => {
    send({ type: 'permission', id: request.id, decision })
    // "Responder no app" (pergunta de um hook do Claude Desktop): traz o app e lembra a pergunta, para o card lido pela UIA não duplicar
    if (decision === 'terminal' && request.origin === 'desktop' && !isDesktopAppRequest(request.id)) {
      send({ type: 'focus', project: request.project, origin: 'desktop' })
      const keys = questionKeys(request.questions)
      if (keys.length) setHandedOff((prev) => [...prev.filter((h) => Date.now() - h.at < HANDOFF_TTL_MS), { keys, at: Date.now() }])
    }
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  const answer = useCallback((request: PermissionRequest, answers: QuestionAnswers) => {
    send({ type: 'permission', id: request.id, decision: 'responder', answers })
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  return { requests, decide, answer }
}
