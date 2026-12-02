import { useEffect, useState } from 'react'

// Hora atual, atualizada na virada de cada passo (padrão: minuto; 1000 = segundo)
export function useClock(stepMs = 60_000) {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timer: number
    const schedule = () => {
      const msToNext = stepMs - (Date.now() % stepMs) + 20
      timer = window.setTimeout(() => {
        setNow(new Date())
        schedule()
      }, msToNext)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [stepMs])

  return now
}
