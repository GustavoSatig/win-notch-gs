import { useCallback, useEffect, useRef } from 'react'
import { screenInput } from './screen-api'
import {
  batchBody,
  BATCH_MS,
  inputNotice,
  inputStep,
  pushKey,
  pushLoose,
  pushTyped,
  takeBatch,
  typedBodies,
  cleanTyped,
  type InputBody,
  type InputStep,
  type Queued,
  type ScreenError,
  type SpecialKey,
  type TypedOp,
} from './screen-logic'
import type { NoteTarget } from './phone-api'

// Envio dos comandos de mouse e teclado do visualizador. Toque, movimento e rolagem entram numa fila que sai em lote a cada 40 ms (o primeiro depois de uma pausa
// sai na hora; entre dois cliques vale o último movimento); só um pedido de lote anda por vez e o que esperou demais é descartado (um clique atrasado cairia no
// lugar errado). O que se digita entra em outra fila e vai em ordem, um pedido por vez; quando o PC pede calma (429) tenta de novo, e quando o controle pausa,
// desliga ou o PC bloqueia, o resto das duas filas é descartado: digitar mais tarde, em outra janela, é pior que perder. Nada do que se digita é guardado: o
// texto só passa por esta fila e pelo corpo do pedido.

const MAX_IN_FLIGHT = 1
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
  const loose = useRef<Queued[]>([])
  const pumping = useRef(false)
  const pausedUntil = useRef(0)
  const inFlight = useRef(0)
  const lastSent = useRef(0)
  /** ponte antiga: não conhece `events` (recusa o lote com 400); passa a mandar um comando por pedido */
  const single = useRef(false)

  useEffect(() => {
    latest.current = events
  })
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      queue.current = []
      loose.current = []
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
    async (body: InputBody | { events: InputBody[] }): Promise<InputStep & { done?: number }> => {
      const r = await screenInput({ host, token }, body)
      const step = inputStep(r.status, r.error, r.ms)
      return r.done === undefined ? step : { ...step, done: r.done }
    },
    [host, token],
  )

  /** Esvazia a fila dos comandos soltos em lotes, um pedido por vez */
  const flush = useCallback(async () => {
    if (inFlight.current >= MAX_IN_FLIGHT) return
    inFlight.current += 1
    try {
      while (alive.current && loose.current.length > 0) {
        // o primeiro depois de uma pausa sai na hora; os seguintes esperam o fim da janela de 40 ms (os movimentos se juntam nela)
        const wait = lastSent.current + BATCH_MS - Date.now()
        if (wait > 0) await sleep(wait)
        if (!alive.current) return
        if (Date.now() < pausedUntil.current) {
          loose.current = []
          return
        }
        const taken = takeBatch(loose.current, Date.now())
        let items = taken.items
        loose.current = taken.rest
        if (items.length === 0) continue
        if (single.current && items.length > 1) {
          // ponte antiga: um comando por pedido
          loose.current = [...items.slice(1), ...loose.current]
          items = items.slice(0, 1)
        }
        lastSent.current = Date.now()
        const step = await request(batchBody(items.map((q) => q.body)))
        if (!alive.current) return
        if (step.kind === 'ok') continue
        if (step.kind === 'slow') {
          // o PC pediu calma: o que não foi volta ao começo da fila e tenta de novo daqui a pouco
          handle(step)
          loose.current = [...items.slice(step.done ?? 0), ...loose.current]
          await sleep(SLOW_RETRY_MS)
          continue
        }
        if (step.kind === 'drop' && items.length > 1) {
          // a ponte recusou o lote inteiro: provavelmente é uma ponte antiga sem `events`; tenta um por vez
          single.current = true
          loose.current = [...items, ...loose.current]
          continue
        }
        if (handle(step)) {
          loose.current = []
          queue.current = []
          return
        }
      }
    } finally {
      inFlight.current -= 1
    }
  }, [request, handle])

  /** Um comando solto (clique, movimento, rolagem): entra na fila e sai no próximo lote */
  const send = useCallback(
    (body: InputBody) => {
      if (Date.now() < pausedUntil.current) return
      loose.current = pushLoose(loose.current, body, Date.now())
      void flush()
    },
    [flush],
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
            loose.current = []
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

  /** Tecla ou combinação da fileira (Apagar junta com o apagar do teclado) */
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
    loose.current = []
  }, [])

  return { send, typed, key, reset }
}
