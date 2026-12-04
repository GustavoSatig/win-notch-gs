import { useEffect, useMemo, useRef, useState } from 'react'
import { onHostMessage } from '../lib/bridge'
import { parseLimit, parseRequests, parseSessions, type RawLimit, type RawRequest, type RawSession } from '../lib/claude'
import { parseUsage, type RawUsage } from '../lib/neko'

// Sessões e pedidos de permissão do Claude Code, enviados pelo host quando os arquivos dos hooks mudam
// onFinished(id): chamado quando uma sessão passa de trabalhando/esperando para pronto (aviso "terminou")
export function useClaude(onFinished?: (sessionId: string) => void) {
  const [raw, setRaw] = useState<{ sessions: RawSession[]; requests: RawRequest[]; limit: RawLimit | null; usage: RawUsage | null }>({
    sessions: [],
    requests: [],
    limit: null,
    usage: null,
  })
  // Relógio lento: tira da lista sessões que envelheceram mesmo sem mensagem nova do host
  const [tick, setTick] = useState(() => Date.now())
  const previous = useRef<Map<string, RawSession['estado']> | null>(null)
  const finishedRef = useRef(onFinished)

  useEffect(() => {
    finishedRef.current = onFinished
  }, [onFinished])

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'claude') return
        // Compara com a leitura anterior (na primeira não avisa nada: sessões antigas)
        const before = previous.current
        if (before) {
          for (const s of message.sessions) {
            const old = before.get(s.id)
            if (s.estado === 'pronto' && (old === 'trabalhando' || old === 'esperando')) finishedRef.current?.(s.id)
          }
        }
        previous.current = new Map(message.sessions.map((s) => [s.id, s.estado]))
        setRaw({ sessions: message.sessions, requests: message.requests, limit: message.limit ?? null, usage: message.usage ?? null })
        setTick(Date.now())
      }),
    [],
  )

  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const sessions = useMemo(() => parseSessions(raw.sessions, tick), [raw.sessions, tick])
  const requests = useMemo(() => parseRequests(raw.requests), [raw.requests])
  // Limite de uso: some sozinho quando passa do horário de volta (o relógio lento confere)
  const limit = useMemo(() => parseLimit(raw.limit, tick), [raw.limit, tick])
  // % do limite (só com a status line do notch configurada); some quando a janela recomeça
  const usage = useMemo(() => parseUsage(raw.usage, tick), [raw.usage, tick])
  return { sessions, requests, limit, usage, tick }
}
