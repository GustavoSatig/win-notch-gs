import type { HostMessage, UiMessage } from '../contracts/messages'
import { MIRROR_KIND, RELAY_KIND } from '../lib/remote'
import { sanitizePatch } from '../lib/remote-settings'
import type { SendOptions } from '../lib/transport'

// Lógica pura do espelho no celular (testada em tools/testes/notch-remoto.test.mjs): resposta da ponte, cache do último de cada tipo, o que o celular pode pedir

export type MirrorProblem = 'desligado' | 'fechado' | 'sem-resposta'
export interface MirrorResponse {
  epoch: string
  seq: number
  reset: boolean
  problem: MirrorProblem | null
  msgs: HostMessage[]
}

/** Último de cada tipo (imagem: por chave): quem assina depois recebe isto na hora */
export interface MirrorCache {
  epoch: string
  seq: number
  last: Map<string, HostMessage>
}

export const newCache = (): MirrorCache => ({ epoch: '', seq: 0, last: new Map() })

const PROBLEMS: readonly string[] = ['desligado', 'fechado', 'sem-resposta']
const EPOCH_RE = /^[0-9a-f]{16}$/

export const PROBLEM_TEXT: Record<MirrorProblem, string> = {
  desligado: 'Desligado no PC: ligue "Notch inteiro no celular" em Ajustes › Celular.',
  fechado: 'Notch fechado no PC.',
  'sem-resposta': 'O notch não respondeu. Confira se ele está aberto no PC.',
}

const keyOf = (message: HostMessage): string => (message.type === 'image' ? `image:${message.key}` : message.type)

/** Corpo de GET /api/mirror -> resposta limpa (a ponte pode ser de outra versão); tipo que o celular não espelha é descartado de novo aqui */
export function parseMirror(raw: unknown): MirrorResponse | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.seq !== 'number' || !Number.isInteger(r.seq) || r.seq < 0 || !Array.isArray(r.msgs)) return null
  const epoch = typeof r.epoch === 'string' && EPOCH_RE.test(r.epoch) ? r.epoch : ''
  const problem = typeof r.problem === 'string' && PROBLEMS.includes(r.problem) ? (r.problem as MirrorProblem) : null
  const msgs = r.msgs.filter((m): m is HostMessage => {
    if (!m || typeof m !== 'object') return false
    const type = (m as { type?: unknown }).type
    return typeof type === 'string' && Object.prototype.hasOwnProperty.call(MIRROR_KIND, type) && MIRROR_KIND[type as HostMessage['type']] === 'mirror'
  })
  return { epoch, seq: r.seq, reset: r.reset === true, problem, msgs }
}

/** Aplica a resposta ao cache e devolve o que entregar aos ouvintes (época nova ou reset: o cache começa de novo) */
export function applyResponse(cache: MirrorCache, res: MirrorResponse): HostMessage[] {
  if (res.reset || (res.epoch && res.epoch !== cache.epoch)) cache.last.clear()
  if (res.epoch) cache.epoch = res.epoch
  cache.seq = res.seq
  for (const message of res.msgs) {
    const key = keyOf(message)
    cache.last.delete(key)
    cache.last.set(key, message)
  }
  return res.msgs
}

/** Tudo que o cache guarda, na ordem: capabilities, notchConfig, imagens, o resto */
export function replayOf(cache: MirrorCache): HostMessage[] {
  const rank = (m: HostMessage) => (m.type === 'capabilities' ? 0 : m.type === 'notchConfig' ? 1 : m.type === 'image' ? 2 : 3)
  return [...cache.last.values()].map((m, i) => ({ m, i })).sort((a, b) => rank(a.m) - rank(b.m) || a.i - b.i).map((x) => x.m)
}

/** Corpo de POST /api/ui: a mensagem só com os campos conhecidos e, quando a pessoa confirmou na tela, `confirm: true` */
export interface RelayBody {
  message: UiMessage
  confirm?: boolean
}

const percent = (v: number): number | null => (Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : null)
const AVELL_MODES = ['Office', 'Balance', 'Turbo']
const POWER_MODES = ['efficiency', 'balanced', 'performance']
const CONTAINER_ACTIONS = ['start', 'stop', 'restart']

/** Fila de prompts pelo celular: no máximo 2000 caracteres (UTF-16, como `length`), sem controle além de \n e \t (as mesmas regras de relay.js e phone-mirror.ps1) */
export const QUEUE_TEXT_MAX = 2000
const QUEUE_ID_RE = /^[\w-]{1,64}$/
const QUEUE_SESSION_RE = /^[\w-]{0,64}$/
// eslint-disable-next-line no-control-regex -- é exatamente a lista de controles que a ponte e o host recusam
const QUEUE_CONTROL_RE =/[\u0000-\u0008\u000B-\u001F\u007F]/

/** Texto do prompt como a ponte e o host aceitam: \r\n e \r viram \n, não pode ser só espaço nem passar do limite nem ter controle; null = recusado */
export function queueTextOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/\r\n?/g, '\n')
  if (!text.trim() || text.length > QUEUE_TEXT_MAX || QUEUE_CONTROL_RE.test(text)) return null
  return text
}

/** Os vigias (`watch`): o celular segura o vigia no PC enquanto a tela está aberta (a ponte guarda por aparelho e o host faz ui OR celular) */
export const isWatchMessage = (message: UiMessage): boolean => Object.prototype.hasOwnProperty.call(RELAY_KIND, message.type) && RELAY_KIND[message.type] === 'watch'

/**
 * O que o celular manda ao PC por POST /api/ui; null = a interface do celular não pede isso (fica sem efeito, nada sai do aparelho).
 * Só os campos conhecidos de cada tipo (as mesmas regras da ponte e do host: relay.js e phone-mirror.ps1).
 * `options.confirm`: a pessoa confirmou na tela. Ligar o Modo Jogo sem isso não sai; esfriar a impressora leva o `confirm: true` da própria mensagem.
 */
export function relayBody(message: UiMessage, options?: SendOptions): RelayBody | null {
  const kind = Object.prototype.hasOwnProperty.call(RELAY_KIND, message.type) ? RELAY_KIND[message.type] : 'drop'
  if (kind !== 'relay' && kind !== 'watch') return null
  switch (message.type) {
    case 'media':
      if (message.action === 'seek') return null // arrastar a onda é só do PC: a ponte também recusa
      return { message: { type: 'media', id: message.id, action: message.action } }
    case 'notchConfig':
      return { message: { type: 'notchConfig' } }
    case 'notchConfigPatch': {
      const patch = sanitizePatch(message.patch, options?.confirm === true) // layout sem a confirmação feita no celular não sai
      if (!patch) return null
      return 'layout' in patch ? { message: { type: 'notchConfigPatch', patch }, confirm: true } : { message: { type: 'notchConfigPatch', patch } }
    }
    case 'deviceWatch':
    case 'audioWatch':
    case 'btWatch':
    case 'dockerWatch':
    case 'printerWatch':
      return { message: { type: message.type, on: message.on === true } }
    case 'volume':
    case 'brightness': {
      const value = percent(message.value)
      return value === null ? null : { message: { type: message.type, value } }
    }
    case 'mute':
    case 'micMute':
      return { message: { type: message.type, on: message.on === true } }
    case 'radio':
      if (message.kind !== 'wifi' && message.kind !== 'bluetooth') return null
      if (message.kind === 'wifi' && message.on !== true) return null // desligar o Wi-Fi pelo celular cortaria o caminho de volta
      return { message: { type: 'radio', kind: message.kind, on: message.on === true } }
    case 'gameMode':
      if (message.on && options?.confirm !== true) return null // ligar fecha apps do PC: só com a confirmação feita no celular
      return message.on ? { message: { type: 'gameMode', on: true }, confirm: true } : { message: { type: 'gameMode', on: false } }
    case 'avell':
      return AVELL_MODES.includes(message.mode) ? { message: { type: 'avell', mode: message.mode } } : null
    case 'powerMode':
      return POWER_MODES.includes(message.mode) ? { message: { type: 'powerMode', mode: message.mode } } : null
    case 'launch':
      return message.target === 'lock' ? { message: { type: 'launch', target: 'lock' } } : null
    case 'audioDefault':
      return typeof message.id === 'string' ? { message: { type: 'audioDefault', id: message.id } } : null
    case 'audioApp': {
      const out: Extract<UiMessage, { type: 'audioApp' }> = { type: 'audioApp', pid: message.pid }
      if (message.volume !== undefined) {
        const volume = percent(message.volume)
        if (volume === null) return null
        out.volume = volume
      }
      if (message.muted !== undefined) out.muted = message.muted === true
      return { message: out }
    }
    case 'btLink':
      return { message: { type: 'btLink', id: message.id, on: message.on === true } }
    case 'battery':
      return { message: { type: 'battery' } }
    case 'dockerCheck':
      return { message: { type: 'dockerCheck' } }
    case 'dockerAction':
      return CONTAINER_ACTIONS.includes(message.action) ? { message: { type: 'dockerAction', id: message.id, action: message.action } } : null
    case 'dockerProject':
      return CONTAINER_ACTIONS.includes(message.action) ? { message: { type: 'dockerProject', project: message.project, action: message.action } } : null
    case 'queue':
      return { message: { type: 'queue' } }
    case 'queueAdd': {
      const text = queueTextOf(message.text)
      return text !== null && typeof message.session === 'string' && QUEUE_SESSION_RE.test(message.session) ? { message: { type: 'queueAdd', text, session: message.session } } : null
    }
    case 'queueRemove':
    case 'queueUp':
      return typeof message.id === 'string' && QUEUE_ID_RE.test(message.id) ? { message: { type: message.type, id: message.id } } : null
    case 'queueTarget':
      return typeof message.id === 'string' && QUEUE_ID_RE.test(message.id) && typeof message.session === 'string' && QUEUE_SESSION_RE.test(message.session) ? { message: { type: 'queueTarget', id: message.id, session: message.session } } : null
    case 'printerAction':
      if (message.action === 'refresh') return { message: { type: 'printerAction', action: 'refresh' } }
      if (message.action === 'cool') return message.confirm === true ? { message: { type: 'printerAction', action: 'cool', confirm: true }, confirm: true } : null
      return null
    default:
      return null
  }
}

/** Junta pedidos de volume/brilho que chegam em rajada (arrastar o controle): sai no máximo 1 por `gapMs`, e o último valor sempre sai (a ponte aceita 30 pedidos em 10 s por aparelho) */
export function createSlider(gapMs: number, now: () => number, setTimer: (fn: () => void, ms: number) => unknown, clearTimer: (id: unknown) => void) {
  const state = new Map<string, { sentAt: number; timer: unknown; last: UiMessage | null }>()
  return {
    /** @param key 'volume' | 'brightness' @param emit envia de verdade */
    push(key: string, message: UiMessage, emit: (message: UiMessage) => void) {
      const entry = state.get(key) ?? { sentAt: -Infinity, timer: null, last: null }
      state.set(key, entry)
      const wait = entry.sentAt + gapMs - now()
      if (wait <= 0 && entry.timer === null) {
        entry.sentAt = now()
        emit(message)
        return
      }
      entry.last = message
      if (entry.timer !== null) return
      entry.timer = setTimer(() => {
        entry.timer = null
        entry.sentAt = now()
        const next = entry.last
        entry.last = null
        if (next) emit(next)
      }, Math.max(0, wait))
    },
    clear() {
      for (const entry of state.values()) if (entry.timer !== null) clearTimer(entry.timer)
      state.clear()
    },
  }
}
