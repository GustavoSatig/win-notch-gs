import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { applyForecast, nameClaudeAccounts, parseUsageSources, type RawUsageFile, type StatusLineState, type UsageSource } from '../lib/usage'
import { usageSamples } from '../lib/usage-forecast'
import { parseUsageRefreshState, type UsageRefreshState } from '../lib/usage-refresh'

const TICK_MS = 60_000 // tira janela que recomeçou e marca leitura velha mesmo sem mensagem nova do host
const NO_LABELS: Record<string, string> = {}

// Uso da IA: leituras que o host manda (arquivos da pasta uso\) e estado da status line do Claude Code.
// labels = nomes que o Gustavo deu às contas do Claude (Ajustes › Uso da IA); com 2 ou mais contas, cada uma vira "Claude · <nome>"
export function useUsage(labels: Record<string, string> = NO_LABELS) {
  const [raw, setRaw] = useState<RawUsageFile[]>([])
  const [status, setStatus] = useState<StatusLineState | null>(null)
  // Consulta do uso ao vivo (host novo): null = o host não manda (antigo ou Linux) e a interface esconde o bloco
  const [refresh, setRefresh] = useState<UsageRefreshState | null>(null)
  const [tick, setTick] = useState(() => Date.now())

  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type === 'usage') {
        setRaw(message.sources)
        setTick(Date.now())
      } else if (message.type === 'usageStatus') {
        setStatus({ state: message.state, detail: message.detail })
      } else if (message.type === 'usageRefreshState') {
        setRefresh(parseUsageRefreshState(message))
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
  // Pede uma consulta do uso na hora (o host recusa no Modo Jogo e com anti-cheat aberto)
  const refreshNow = useCallback(() => send({ type: 'usageRefresh' }), [])
  return { sources, status, install, refresh, refreshNow, now: tick }
}

export type UsageApi = ReturnType<typeof useUsage>
