import type { HostMessage, UiMessage } from '../contracts/messages'
import type { Transport } from '../lib/transport'
import { applyResponse, newCache, parseMirror, relayBody, replayOf, type MirrorProblem } from './mirror-core'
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
      failures = 0
      deliver(applyResponse(cache, res))
      setStatus({ state: 'live', problem: res.problem, ready: status.ready || res.problem === null })
      if (res.problem) await wait(PROBLEM_WAIT_MS) // a ponte responde na hora quando há problema: não gira em falso
    }
    running = false
  }

  const onVisibility = () => {
    if (stopped) return
    if (document.visibilityState === 'visible') void loop()
    else abort?.abort()
  }

  return {
    kind: 'relay',
    send(message: UiMessage) {
      const body = relayBody(message)
      if (body) void postUi(note, body)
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
      document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
