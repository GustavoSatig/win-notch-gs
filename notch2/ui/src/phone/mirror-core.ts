import type { HostMessage, UiMessage } from '../contracts/messages'
import { MIRROR_KIND, RELAY_KIND } from '../lib/remote'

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

/** O que o celular manda ao PC por POST /api/ui; null = a interface do celular não pede isso (fica sem efeito, nada sai do aparelho) */
export function relayBody(message: UiMessage): { message: UiMessage } | null {
  if (!Object.prototype.hasOwnProperty.call(RELAY_KIND, message.type) || RELAY_KIND[message.type] !== 'relay') return null
  if (message.type === 'media') return { message: { type: 'media', id: message.id, action: message.action } }
  if (message.type === 'notchConfig') return { message: { type: 'notchConfig' } }
  return null
}
