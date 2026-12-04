import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseUsageSources, type RawUsageFile, type StatusLineState, type UsageSource } from '../lib/usage'

// Uso da IA: leituras que o host manda (arquivos da pasta uso\) e estado da status line do Claude Code
// Encaixe da Fase R: a Fase S preenche o relógio lento e o pedido do estado
export function useUsage() {
  const [raw, setRaw] = useState<RawUsageFile[]>([])
  const [status, setStatus] = useState<StatusLineState | null>(null)
  const [tick] = useState(() => Date.now())

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'usage') setRaw(message.sources)
        else if (message.type === 'usageStatus') setStatus({ state: message.state, detail: message.detail })
      }),
    [],
  )

  const sources = useMemo<UsageSource[]>(() => parseUsageSources(raw, tick), [raw, tick])
  // remove = true desfaz a instalação (volta a status line original)
  const install = useCallback((remove: boolean) => send({ type: 'usageInstall', remove }), [])
  return { sources, status, install }
}

export type UsageApi = ReturnType<typeof useUsage>
