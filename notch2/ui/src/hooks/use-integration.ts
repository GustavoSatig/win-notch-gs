import { useCallback, useEffect, useMemo, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import type { ClaudeFixResult, ClaudeFixTarget, ClaudeHealth } from '../lib/integration'

// Saúde da integração do Claude Code: o host só confere a pedido (ao abrir a página e depois de corrigir)
export function useIntegration() {
  const [health, setHealth] = useState<ClaudeHealth | null>(null)
  const [fixResult, setFixResult] = useState<ClaudeFixResult | null>(null)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'claudeHealth') {
          setHealth(message)
        } else if (message.type === 'claudeFixResult') {
          setFixResult({ target: message.target, ok: message.ok, output: message.output })
        }
      }),
    [],
  )

  const refresh = useCallback(() => send({ type: 'claudeHealth' }), [])
  const actions = useMemo(
    () => ({
      refresh,
      fix: (target: ClaudeFixTarget) => {
        setFixResult(null)
        send({ type: 'claudeFix', target })
      },
      vscodeTerminal: (action: 'copy' | 'enable') => send({ type: 'vscodeTerminal', action }),
    }),
    [refresh],
  )

  return { health, fixResult, actions }
}

export type IntegrationApi = ReturnType<typeof useIntegration>
