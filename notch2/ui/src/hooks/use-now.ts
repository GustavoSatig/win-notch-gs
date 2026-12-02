import { useEffect, useState } from 'react'

// Hora atual que se atualiza a cada "intervalMs" só enquanto "enabled" (ex.: cronômetro com o painel aberto)
// Parado, devolve o último valor: combine com outra fonte de hora (ex.: Math.max(now, tick))
export function useNow(intervalMs: number, enabled: boolean) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(timer)
  }, [intervalMs, enabled])

  return now
}
