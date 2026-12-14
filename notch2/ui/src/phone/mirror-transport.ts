import type { HostMessage, UiMessage } from '../contracts/messages'
import type { SendOptions, Transport } from '../lib/transport'
import { applyResponse, createSlider, isWatchMessage, newCache, parseMirror, relayBody, replayOf, type MirrorProblem } from './mirror-core'
import { fetchMirror, postUi, type NoteTarget } from './phone-api'

// Transporte `relay`: faz a interface do notch (hooks e cartões de verdade) falar com o PC pela ponte do note.
//   host -> interface: long-poll em GET /api/mirror (a ponte segura até 25 s), cada resposta vira mensagens do host para quem assinou
//   interface -> host: só o que RELAY_KIND libera, por POST /api/ui; o resto não sai do celular
// Pausa com a aba escondida (o navegador congela a conexão) e recomeça ao voltar; erro de rede espera 2 s, 5 s, 10 s.

export type MirrorState = 'connecting' | 'live' | 'offline' | 'revoked'
export interface MirrorStatus {
  state: MirrorState
  problem: MirrorProblem | null
  /** já chegou o primeiro lote (antes disso o PhoneNotch mostra "Conectando ao notch…") */
  ready: boolean
}

const BACKOFF_MS = [2000, 5000, 10000]
const PROBLEM_WAIT_MS = 3000
/** Volume e brilho em rajada (arrastar o controle): no máximo 1 pedido a cada 150 ms, o último valor sempre sai */
const SLIDER_GAP_MS = 150

export interface MirrorTransport extends Transport {
  start(): void
  stop(): void
}

export function createMirrorTransport(note: NoteTarget, onStatus: (status: MirrorStatus) => void): MirrorTransport {
  const listeners = new Set<(message: HostMessage) => void>()
  const cache = newCache()
  let status: MirrorStatus = { state: 'connecting', problem: null, ready: false }
  let stopped = true
  let running = false
  let abort: AbortController | null = null
  let failures = 0
  /** Vigias ligados por esta tela (deviceWatch, audioWatch...): a ponte os esquece 30 s depois da última consulta, então são repetidos ao voltar */
  const watches = new Map<string, boolean>()
  let resync = false
  const slider = createSlider(SLIDER_GAP_MS, () => Date.now(), (fn, ms) => window.setTimeout(fn, ms), (id) => window.clearTimeout(id as number))

  const post = (body: ReturnType<typeof relayBody>) => {
    if (body) void postUi(note, body)
  }
  const resendWatches = () => {
    for (const [type, on] of watches) if (on) post(relayBody({ type, on } as UiMessage))
  }

  const setStatus = (next: Partial<MirrorStatus>) => {
    status = { ...status, ...next }
    onStatus(status)
  }
  const deliver = (messages: HostMessage[]) => {
    for (const message of messages) for (const listener of [...listeners]) listener(message)
  }
  const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

  async function loop() {
    if (running) return
    running = true
    while (!stopped) {
      abort = new AbortController()
      const { status: code, json } = await fetchMirror(note, cache.epoch, cache.seq, abort.signal)
      if (stopped) break
      if (abort.signal.aborted) {
        // cortada por nós: aba escondida = pausa; senão (parar e começar de novo no mesmo instante) segue direto
        if (document.visibilityState === 'hidden') break
        continue
      }
      if (code === 401) {
        setStatus({ state: 'revoked' })
        break
      }
      const res = code === 200 ? parseMirror(json) : null
      if (!res) {
        // 0 = sem rede ou consulta cortada; 429 = consultas demais deste aparelho (outra aba): espera e tenta de novo
        if (document.visibilityState === 'hidden') break
        failures += 1
        setStatus({ state: 'offline' })
        await wait(BACKOFF_MS[Math.min(failures - 1, BACKOFF_MS.length - 1)])
        continue
      }
      if (failures > 0) resync = true // a rede voltou: a ponte pode ter esquecido os vigias
      failures = 0
      const before = cache.epoch
      deliver(applyResponse(cache, res))
      if (before && cache.epoch !== before) resync = true // ponte reiniciou ou o espelho recomeçou: época nova
      if (resync) {
        resync = false
        resendWatches()
      }
      setStatus({ state: 'live', problem: res.problem, ready: status.ready || res.problem === null })
      if (res.problem) await wait(PROBLEM_WAIT_MS) // a ponte responde na hora quando há problema: não gira em falso
    }
    running = false
  }

  const onVisibility = () => {
    if (stopped) return
    if (document.visibilityState === 'visible') {
      resync = true // voltou do segundo plano: a ponte pode ter esquecido os vigias (30 s sem consulta)
      void loop()
    } else abort?.abort()
  }

  return {
    kind: 'relay',
    send(message: UiMessage, options?: SendOptions) {
      const body = relayBody(message, options)
      if (!body) return
      if (isWatchMessage(message)) {
        watches.set(message.type, (message as { on?: boolean }).on === true)
        post(body)
      } else if (message.type === 'volume' || message.type === 'brightness') {
        slider.push(message.type, body.message, (next) => post(relayBody(next)))
      } else post(body)
    },
    subscribe(listener) {
      listeners.add(listener)
      // quem assina depois do primeiro lote recebe o estado de agora
      for (const message of replayOf(cache)) listener(message)
      return () => listeners.delete(listener)
    },
    start() {
      if (!stopped) return
      stopped = false
      document.addEventListener('visibilitychange', onVisibility)
      if (document.visibilityState === 'visible') void loop()
    },
    stop() {
      stopped = true
      abort?.abort()
      slider.clear()
      // sai da tela: solta os vigias já (senão a ponte os segura até 30 s depois da última consulta)
      for (const [type, on] of watches) if (on) post(relayBody({ type, on: false } as UiMessage))
      watches.clear()
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
