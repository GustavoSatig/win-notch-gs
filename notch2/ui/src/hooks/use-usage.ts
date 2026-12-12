import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { applyForecast, nameClaudeAccounts, parseUsageSources, type RawUsageFile, type StatusLineState, type UsageSource } from '../lib/usage'
import { usageSamples } from '../lib/usage-forecast'

const TICK_MS = 60_000 // tira janela que recomeçou e marca leitura velha mesmo sem mensagem nova do host
const NO_LABELS: Record<string, string> = {}

// Uso da IA: leituras que o host manda (arquivos da pasta uso\) e estado da status line do Claude Code.
// labels = nomes que o Gustavo deu às contas do Claude (Ajustes › Uso da IA); com 2 ou mais contas, cada uma vira "Claude · <nome>"
export function useUsage(labels: Record<string, string> = NO_LABELS) {
  const [raw, setRaw] = useState<RawUsageFile[]>([])
  const [status, setStatus] = useState<StatusLineState | null>(null)
  const [tick, setTick] = useState(() => Date.now())

  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type === 'usage') {
        setRaw(message.sources)
        setTick(Date.now())
      } else if (message.type === 'usageStatus') {
        setStatus({ state: message.state, detail: message.detail })
      }
    })
    send({ type: 'usageStatus' }) // pede o estado da status line e as leituras
    return off
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setTick(Date.now()), TICK_MS)
    return () => window.clearInterval(timer)
  }, [])

  // A previsão usa as leituras guardadas em memória (módulo da interface: o hook pode estar montado mais de uma vez); o tick recalcula o texto
  const forecast = useMemo<UsageSource[]>(() => applyForecast(parseUsageSources(raw, tick), usageSamples, tick), [raw, tick])
  const sources = useMemo<UsageSource[]>(() => nameClaudeAccounts(forecast, labels), [forecast, labels])
  // remove = true desfaz a instalação (volta a status line original)
  const install = useCallback((remove: boolean) => send({ type: 'usageInstall', remove }), [])
  return { sources, status, install, now: tick }
}

export type UsageApi = ReturnType<typeof useUsage>
