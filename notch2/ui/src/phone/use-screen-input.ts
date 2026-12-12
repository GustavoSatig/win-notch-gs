import { useCallback, useEffect, useRef } from 'react'
import { screenInput } from './screen-api'
import { inputNotice, inputStep, pushKey, pushTyped, typedBodies, cleanTyped, type InputBody, type InputStep, type ScreenError, type SpecialKey, type TypedOp } from './screen-logic'
import type { NoteTarget } from './phone-api'

// Envio dos comandos de mouse e teclado do visualizador. Toque e rolagem vão soltos (se a rede estiver devagar, o que passa de 3 em andamento é descartado: um
// clique atrasado cairia no lugar errado). O que se digita entra numa fila e vai em ordem, um pedido por vez; quando o PC pede calma (429) tenta de novo, e quando
// o controle pausa, desliga ou o PC bloqueia, o resto da fila é descartado: digitar mais tarde, em outra janela, é pior que perder. Nada do que se digita é
// guardado: o texto só passa por esta fila e pelo corpo do pedido.

const MAX_IN_FLIGHT = 3
const SLOW_RETRY_MS = 150
const FAIL_RETRY_MS = 400
const FAIL_TRIES = 2

export interface ScreenInputEvents {
  /** aviso curto para mostrar ao usuário */
  notice: (text: string) => void
  /** o PC cortou o controle (ajuste desligado ou cortado lá): a sessão segue só vendo */
  controlOff: () => void
  /** a visão acabou (parada no PC, outro aparelho, sessão revogada...) */
  end: (error: ScreenError) => void
}

const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

export function useScreenInput(note: NoteTarget, events: ScreenInputEvents) {
  const { host, token } = note
  const alive = useRef(true)
  const latest = useRef(events)
  const queue = useRef<TypedOp[]>([])
  const pumping = useRef(false)
  const pausedUntil = useRef(0)
  const inFlight = useRef(0)

  useEffect(() => {
    latest.current = events
  })
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      queue.current = []
    }
  }, [])

  /** O que fazer com a resposta: avisa, e devolve true se a fila toda deve ser descartada */
  const handle = useCallback((step: InputStep): boolean => {
    const text = inputNotice(step)
    if (text) latest.current.notice(text)
    if (step.kind === 'paused') pausedUntil.current = Date.now() + step.ms
    if (step.kind === 'off') latest.current.controlOff()
    if (step.kind === 'end') latest.current.end(step.error)
    return step.kind === 'paused' || step.kind === 'off' || step.kind === 'locked' || step.kind === 'end'
  }, [])

  const request = useCallback(
    async (body: InputBody): Promise<InputStep> => {
      const r = await screenInput({ host, token }, body)
      return inputStep(r.status, r.error, r.ms)
    },
    [host, token],
  )

  /** Um comando solto (clique, rolagem): sem fila, sem nova tentativa */
  const send = useCallback(
    async (body: InputBody) => {
      if (Date.now() < pausedUntil.current || inFlight.current >= MAX_IN_FLIGHT) return
      inFlight.current += 1
      try {
        const step = await request(body)
        if (alive.current && step.kind !== 'ok') handle(step)
      } finally {
        inFlight.current -= 1
      }
    },
    [request, handle],
  )

  const pump = useCallback(async () => {
    if (pumping.current) return
    pumping.current = true
    try {
      while (alive.current && queue.current.length > 0) {
        const op = queue.current.shift() as TypedOp
        for (const body of typedBodies(op)) {
          let tries = 0
          let stop = false
          for (;;) {
            if (!alive.current) return
            if (Date.now() < pausedUntil.current) {
              stop = true
              break
            }
            const step = await request(body)
            if (!alive.current) return
            if (step.kind === 'ok') break
            if (step.kind === 'slow') {
              await sleep(SLOW_RETRY_MS)
              continue
            }
            if (step.kind === 'fail' && tries < FAIL_TRIES) {
              tries += 1
              await sleep(FAIL_RETRY_MS)
              continue
            }
            if (handle(step)) stop = true
            break
          }
          if (stop) {
            queue.current = []
            break
          }
        }
      }
    } finally {
      pumping.current = false
    }
  }, [request, handle])

  /** O campo de digitação mudou: `deleted` caracteres apagados do fim e `inserted` de texto novo */
  const typed = useCallback(
    (deleted: number, inserted: string) => {
      queue.current = pushTyped(queue.current, deleted, cleanTyped(inserted))
      void pump()
    },
    [pump],
  )

  /** Tecla da fileira (Enter, Tab, Esc, setas, Win; Apagar junta com o apagar do teclado) */
  const key = useCallback(
    (name: SpecialKey) => {
      queue.current = pushKey(queue.current, name)
      void pump()
    },
    [pump],
  )

  /** Joga fora o que ainda não foi (o controle foi desligado) */
  const reset = useCallback(() => {
    queue.current = []
  }, [])

  return { send, typed, key, reset }
}
