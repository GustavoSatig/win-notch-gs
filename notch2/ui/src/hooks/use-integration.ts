import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { ClaudeFixResult, ClaudeFixTarget, ClaudeHealth } from '../lib/integration'

// Última conferência: a página mostra isto na hora e troca quando a nova chega
let lastHealth: ClaudeHealth | null = null

// Saúde da integração do Claude Code: o host só confere a pedido. Este hook pede ao abrir a página; depois de corrigir o host manda sozinho
export function useIntegration() {
  const [health, setHealth] = useState<ClaudeHealth | null>(lastHealth)
  const [fixResult, setFixResult] = useState<ClaudeFixResult | null>(null)

  useEffect(() => {
    const off = onHostMessage((message) => {
      if (message.type === 'claudeHealth') {
        lastHealth = message
        setHealth(message)
      } else if (message.type === 'claudeFixResult') {
        setFixResult({ target: message.target, ok: message.ok, output: message.output })
      }
    })
    send({ type: 'claudeHealth' })
    return off
  }, [])

  const refresh = useCallback(() => send({ type: 'claudeHealth' }), [])
  const actions = useMemo(
    () => ({
      refresh,
      fix: (target: ClaudeFixTarget) => {
        setFixResult(null)
        send({ type: 'claudeFix', target })
      },
      vscodeTerminal: (action: 'copy' | 'enable') => {
        setFixResult(null)
        send({ type: 'vscodeTerminal', action })
      },
      clearResult: () => setFixResult(null),
    }),
    [refresh],
  )

  return { health, fixResult, actions }
}

export type IntegrationApi = ReturnType<typeof useIntegration>
