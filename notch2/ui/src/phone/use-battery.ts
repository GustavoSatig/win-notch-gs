import { useEffect, useRef } from 'react'
import { createBatteryReporter, type BatteryDocument, type BatteryNavigator } from './battery-logic'
import { sendBattery } from './phone-api'
import type { NoteTarget } from './phone-api'

type Target = NoteTarget & { id: string }

/**
 * Manda a bateria do celular aos notes do painel (battery-logic.ts) enquanto o app está aberto. Sem `getBattery` (Firefox, Safari) não faz nada.
 * `notes` são só os notes com Tailscale (os que têm token); a lista pode mudar sem reiniciar a leitura.
 */
export function useBattery(notes: readonly Target[]): void {
  const reporter = useRef<ReturnType<typeof createBatteryReporter<Target>> | null>(null)
  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof document === 'undefined') return
    const next = createBatteryReporter<Target>({ nav: navigator as unknown as BatteryNavigator, doc: document as unknown as BatteryDocument, send: sendBattery })
    reporter.current = next
    next.start()
    return () => {
      next.stop()
      reporter.current = null
    }
  }, [])
  useEffect(() => {
    reporter.current?.setTargets(notes)
  }, [notes])
}
