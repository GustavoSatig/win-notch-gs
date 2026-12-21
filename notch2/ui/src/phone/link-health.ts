// Saúde da conexão do celular com um note (lógica pura, testada em tools/testes/conexao.test.mjs): decide quando é "Reconectando…" e quando é
// "Fora de alcance" de verdade, separa "PC desligado" de "notch reiniciando" e ajusta o tempo limite pela latência. Quem chama passa o relógio e o que
// aconteceu; aqui não há fetch, timer nem DOM.
//
// Estados por note: ok · slow (mediana dos últimos 5 tempos de resposta acima de 1,5 s) · retrying (1ª e 2ª falha, ou 12 s sem sucesso ainda não passou)
// · starting (a ponte ou o `serve` respondeu, mas o notch está fechado ou reiniciando) · network (3 falhas seguidas ou 12 s sem resposta: fora de alcance).

export type LinkState = 'ok' | 'slow' | 'retrying' | 'starting' | 'network'
export type FailureKind = 'network' | 'starting'

export interface LinkHealth {
  /** Últimos tempos de resposta com sucesso (ms), até 5 */
  rtts: number[]
  /** Falhas seguidas contadas (várias consultas que falham juntas contam uma só) */
  failures: number
  firstFailAt: number
  lastFailAt: number
  /** Tipo da última falha (null sem falha) */
  kind: FailureKind | null
}

export const EMPTY_HEALTH: LinkHealth = { rtts: [], failures: 0, firstFailAt: 0, lastFailAt: 0, kind: null }

/** Tempo limite sem medida nenhuma ainda, e os extremos */
export const BASE_TIMEOUT_MS = 4000
export const MAX_TIMEOUT_MS = 10000
/** Acima disso (mediana) a conexão é "lenta" */
export const SLOW_RTT_MS = 1500
/** Falhas dentro deste intervalo (consultas paralelas do mesmo momento) contam como uma */
const SAME_FAILURE_MS = 1500
const NETWORK_AFTER_MS = 12000
const NETWORK_AFTER_FAILURES = 3
const KEEP_RTTS = 5

export const RETRYING_TEXT = 'Reconectando…'
export const STARTING_TEXT = 'O PC está ligado, mas o notch está fechado ou reiniciando'
export const SLOW_TEXT = 'Conexão lenta'
export const TAILSCALE_PHONE_TEXT = 'Nenhum PC responde. O Tailscale deste celular pode estar desligado.'
export const OFFLINE_PHONE_TEXT = 'Sem internet no celular'
/** Abre o app do Tailscale no Android (só faz sentido lá) */
export const TAILSCALE_INTENT = 'intent://#Intent;package=com.tailscale.ipn;end'

/**
 * O que uma resposta diz sobre o CAMINHO (não sobre o pedido):
 * 'network' = nada chegou (status 0: sem rede, tempo esgotado, TLS) · 'starting' = 502/503/504 sem o JSON da ponte (o `serve` não achou a ponte) ou o 503 "iniciando"
 * da própria ponte · null = a ponte respondeu (mesmo um erro dela, como 401 ou 403): o caminho está bom.
 */
export function classifyFailure(status: number, json: unknown): FailureKind | null {
  if (status === 0) return 'network'
  const bridgeError = typeof json === 'object' && json !== null && typeof (json as { error?: unknown }).error === 'string' ? (json as { error: string }).error : null
  if (status === 503 && bridgeError === 'iniciando') return 'starting'
  if ((status === 502 || status === 503 || status === 504) && bridgeError === null) return 'starting'
  return null
}

/** Resposta da ponte (qualquer uma): guarda o tempo e zera as falhas */
export function recordSuccess(health: LinkHealth, rtt: number): LinkHealth {
  const sample = Number.isFinite(rtt) && rtt >= 0 ? rtt : 0
  return { rtts: [...health.rtts, sample].slice(-KEEP_RTTS), failures: 0, firstFailAt: 0, lastFailAt: 0, kind: null }
}

/** Falha de caminho. Falhas quase ao mesmo tempo (consultas paralelas) contam uma só: o "Reconectando…" não vira "Fora de alcance" de um golpe */
export function recordFailure(health: LinkHealth, kind: FailureKind, now: number): LinkHealth {
  if (health.failures > 0 && now - health.lastFailAt < SAME_FAILURE_MS) return { ...health, kind }
  return { ...health, failures: health.failures + 1, firstFailAt: health.failures > 0 ? health.firstFailAt : now, lastFailAt: now, kind }
}

/** Mediana dos últimos tempos (null sem nenhum) */
export function medianRtt(health: LinkHealth): number | null {
  if (health.rtts.length === 0) return null
  const sorted = [...health.rtts].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** Tempo limite de uma consulta: entre 4 e 10 s, 3 × a mediana + 1 s (pelo relé, com tempo de 1,3 s, uma consulta de 4 s dava "fora de alcance") */
export function requestTimeoutMs(health: LinkHealth): number {
  const median = medianRtt(health)
  if (median === null) return BASE_TIMEOUT_MS
  return Math.min(MAX_TIMEOUT_MS, Math.max(BASE_TIMEOUT_MS, Math.round(3 * median + 1000)))
}

/** Estado do note agora */
export function linkState(health: LinkHealth, now: number): LinkState {
  if (health.failures > 0) {
    if (health.kind === 'starting') return health.failures >= 2 ? 'starting' : 'retrying'
    return health.failures >= NETWORK_AFTER_FAILURES || now - health.firstFailAt >= NETWORK_AFTER_MS ? 'network' : 'retrying'
  }
  const median = medianRtt(health)
  return median !== null && median > SLOW_RTT_MS ? 'slow' : 'ok'
}

/**
 * Quanto esperar até tentar de novo depois de uma falha: 2 s, 5 s e depois a cada 15 s (0 = sem falha, vale o ritmo normal).
 * Com o notch reiniciando (`starting`) o PC responde e a volta é rápida: fica em 5 s, para o card não esperar 15 s depois de a ponte voltar.
 */
export function retryDelayMs(health: LinkHealth): number {
  if (health.failures <= 0) return 0
  if (health.failures === 1) return 2000
  if (health.failures === 2 || health.kind === 'starting') return 5000
  return 15000
}

/**
 * Faixa de aviso do celular: com a internet do aparelho fora, "Sem internet no celular"; com internet mas nenhum note respondendo
 * (todos `network`), "o Tailscale deste celular pode estar desligado". Sem note nenhum ou com algum respondendo = nada.
 */
export function phoneBanner(states: readonly (string | null)[], online: boolean): 'offline' | 'tailscale' | null {
  if (states.length === 0 || states.some((s) => s === 'ok' || s === 'slow')) return null
  if (!online) return 'offline'
  return states.every((s) => s === 'network') ? 'tailscale' : null
}
