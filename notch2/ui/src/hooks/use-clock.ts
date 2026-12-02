import { useEffect, useState } from 'react'

// Hora atual, atualizada na virada de cada minuto (sem timer por segundo)
export function useClock() {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timer: number
    const schedule = () => {
      const msToNextMinute = 60_000 - (Date.now() % 60_000) + 50
      timer = window.setTimeout(() => {
        setNow(new Date())
        schedule()
      }, msToNextMinute)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])

  return now
}
