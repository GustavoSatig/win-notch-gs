import { useCallback, useEffect, useRef, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { isLow, KIND_LABEL, LOW_RESET, sortAccessories, type Accessory } from '../lib/accessories'
import { pushNotice } from '../lib/notices'

const ALERT_MS = 12_000 // tempo do aviso de bateria baixa na tela

// Bateria dos acessórios: lista para a aba Note e aviso (uma vez por aparelho) quando fica baixa
export function useAccessories() {
  const [devices, setDevices] = useState<Accessory[]>([])
  const [alert, setAlert] = useState<Accessory | null>(null)
  const alerted = useRef(new Set<string>())
  const timer = useRef<number | undefined>(undefined)

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'battery') return
        const list = sortAccessories(message.devices)
        setDevices(list)
        for (const d of list) {
          // carregou ou subiu de novo: o próximo "bateria baixa" volta a avisar
          if (d.charging || (d.level !== null && d.level >= LOW_RESET)) alerted.current.delete(d.id)
        }
        const low = list.find((d) => isLow(d) && !alerted.current.has(d.id))
        if (low) {
          alerted.current.add(low.id)
          send({ type: 'sound', kind: 'attention' })
          pushNotice({ id: `battery:${low.id}:${Date.now()}`, source: 'battery', priority: 'high', title: `${KIND_LABEL[low.kind]} com ${low.level}% de bateria`, text: low.name, actions: [], at: Date.now() })
          window.clearTimeout(timer.current)
          setAlert(low)
          timer.current = window.setTimeout(() => setAlert(null), ALERT_MS)
        }
      }),
    [],
  )

  const dismiss = useCallback(() => {
    window.clearTimeout(timer.current)
    setAlert(null)
  }, [])
  const refresh = useCallback(() => send({ type: 'battery' }), [])

  return { devices, alert, dismiss, refresh }
}
