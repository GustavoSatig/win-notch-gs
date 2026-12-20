import { useEffect, useState } from 'react'
import { onHostMessage, send } from '../lib/bridge'
import { parseRemotePower, powerCountdownMax, remainingSeconds, type RemotePowerCountdown } from '../lib/remote-power'

/**
 * Contagem de energia (mensagem remotePower do host): a pedida pelo celular (15 s) ou pelo menu do notch (10 s, origin 'notch').
 * Guarda só o último estado: action nulo (ou lixo) = sem contagem.
 * O número do cartão anda de 1 em 1 s, e só enquanto a contagem existe; passou do fim e o host não disse nada = o cartão some sozinho
 * (o host é quem cancela e executa: aqui é só aviso). `cancel` manda remotePowerCancel (o host cancela e responde com action nulo);
 * `now` manda powerNow (o host executa já, só a contagem de origem notch).
 */
export function useRemotePower() {
  const [countdown, setCountdown] = useState<RemotePowerCountdown | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'remotePower') return
        const next = parseRemotePower(message)
        if (next) setNow(Date.now())
        setCountdown(next)
      }),
    [],
  )

  const until = countdown?.until
  useEffect(() => {
    if (until === undefined) return
    const timer = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t > until + 2000) window.clearInterval(timer) // passou do fim e o host não disse nada: o cartão já sumiu, o relógio para
    }, 1000)
    return () => window.clearInterval(timer)
  }, [until])

  // O host ainda pode estar com a interface atrasada: 2 s de folga depois do fim antes de esconder (ele manda action nulo ao executar)
  const visible = countdown !== null && now <= countdown.until + 2000
  const seconds = countdown ? remainingSeconds(countdown.until, now, powerCountdownMax(countdown.origin)) : 0
  return {
    countdown: visible ? countdown : null,
    seconds,
    origin: countdown?.origin ?? 'celular',
    cancel: () => send({ type: 'remotePowerCancel' }),
    now: () => send({ type: 'powerNow' }),
  }
}
