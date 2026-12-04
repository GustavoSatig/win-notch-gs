import { useCallback } from 'react'
import type { UsageAlertSettings } from '../lib/settings'
import type { UsageAlert, UsageSource } from '../lib/usage'

// Avisos de uso da IA (50/75/90/95%): entram na central de avisos e aparecem na tela
// Encaixe da Fase R: a Fase S preenche (molde: use-meeting-alerts)
export function useUsageAlerts(sources: UsageSource[], alerts: UsageAlertSettings, game: boolean): { alert: UsageAlert | null; dismiss: () => void } {
  void sources
  void alerts
  void game
  const dismiss = useCallback(() => {}, [])
  return { alert: null, dismiss }
}
