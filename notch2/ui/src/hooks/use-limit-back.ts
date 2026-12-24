import { useCallback, useEffect, useRef, useState } from 'react'
import { send } from '../lib/bridge'
import type { ClaudeLimit, ClaudeSession } from '../lib/claude'
import { backCardVisible, LIMIT_BACK_KEY, limitUntil, loadPending, stepLimitBack, type PendingLimit } from '../lib/limit-back'
import { pushNotice } from '../lib/notices'
import { isClaudeSource, LIMIT_BACK_TITLE, levelColor, type UsageAlert, type UsageSource } from '../lib/usage'
import { USAGE_LEVELS } from '../lib/settings'

const FULL_PERCENT = 99

function savePending(p: PendingLimit | null) {
  try {
    if (p) localStorage.setItem(LIMIT_BACK_KEY, JSON.stringify(p))
    else localStorage.removeItem(LIMIT_BACK_KEY)
  } catch {
    // sem espaço: fica só na memória
  }
}

interface Options {
  /** limite valendo agora (useClaude) */
  limit: ClaudeLimit | null
  sessions: ClaudeSession[]
  sources: UsageSource[]
  /** relógio lento do useClaude (30 s): é ele que dispara a conferência, nenhum timer novo */
  tick: number
  /** ajuste "Avisos de uso" */
  on: boolean
  game: boolean
  /** silêncio que esconde os avisos de baixa prioridade (lib/quiet.ts › hush): chamada, silêncio manual, foco */
  hush: boolean
}

// "O limite do Claude voltou": guarda o limite que viu (sobrevive ao reinício do notch) e avisa uma vez, 60 s depois do horário de volta.
// Cartão de 60 s com som e uma linha no sino. Modo Jogo: só o sino. Em silêncio: só o sino (o som quem cala é o bridge; o cartão não sai). Modo fino: som e sino (a superfície esconde o cartão)
export function useLimitBack({ limit, sessions, sources, tick, on, game, hush }: Options): { alert: UsageAlert | null; dismiss: () => void } {
  const [fired, setFired] = useState<UsageAlert | null>(null)
  const pending = useRef<PendingLimit | null | undefined>(undefined) // undefined = ainda não leu do localStorage
  const quiet = useRef({ on, game })
  useEffect(() => {
    quiet.current = { on, game }
  }, [on, game])

  useEffect(() => {
    if (pending.current === undefined) {
      try {
        pending.current = loadPending(localStorage.getItem(LIMIT_BACK_KEY))
      } catch {
        pending.current = null
      }
    }
    const now = Math.max(tick, Date.now())
    const claude = sources.filter((s) => isClaudeSource(s.id) && !s.stale)
    const windows = claude.flatMap((s) => s.windows)
    const until = limit ? limitUntil(limit, windows, now) : null
    // Fim da sessão mais recente que terminou sem erro
    let workedAt: number | null = null
    for (const s of sessions) if (s.state === 'done' && !s.failed && s.finishedAt && (workedAt === null || s.finishedAt > workedAt)) workedAt = s.finishedAt
    // O uso, lido depois da hora de volta, ainda marca cheio?
    const back = pending.current?.until
    const stillFull = back !== undefined && claude.some((s) => s.updatedAt > back && s.windows.some((w) => w.percent >= FULL_PERCENT && (w.resetsAt === null || w.resetsAt > now)))
    const step = stepLimitBack(pending.current ?? null, { limit, until, workedAt, stillFull, now })
    const changed = JSON.stringify(step.pending) !== JSON.stringify(pending.current ?? null)
    pending.current = step.pending
    if (changed) savePending(step.pending)
    if (!step.fire || !step.pending || !quiet.current.on) return
    const text = 'Pode voltar a usar'
    pushNotice({ id: `usage:limit-back:${step.pending.since}`, source: 'usage', priority: 'high', title: LIMIT_BACK_TITLE, text, actions: [], at: now, color: levelColor(0) })
    if (quiet.current.game) return
    send({ type: 'sound', kind: 'attention' })
    // level e percent não valem num aviso `back`; os campos existem só porque o tipo os pede
    setFired({ key: `limit-back:${step.pending.since}`, sourceName: 'Claude', windowLabel: '', percent: 0, level: USAGE_LEVELS[0], resetsAt: null, at: now, back: true })
  }, [tick, limit, sessions, sources])

  const dismiss = useCallback(() => setFired(null), [])

  // O cartão dura 60 s pelo relógio lento (sem timer): some no primeiro tick depois disso
  const visible = fired && on && !game && !hush && backCardVisible(fired.at, tick) ? fired : null
  return { alert: visible, dismiss }
}
