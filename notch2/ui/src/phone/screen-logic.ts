// Lógica pura de "Ver a tela do PC" na PWA (testada em tools/testes/phone.test.mjs): corpo das respostas da ponte (/api/screen/*), motivos de erro,
// o que fazer a cada resposta de quadro, zoom e arrasto. O celular só recebe um JPEG por consulta; nada é guardado nem vai a outro lugar.
import { ERROR_TEXT } from './phone-logic'

/** Informação do PC (GET /api/pc › pc.screen): o ajuste "Deixar o celular ver a tela" e quantas telas o PC tem */
export interface ScreenInfo {
  enabled: boolean
  count: number
}

/** Sessão aberta pela ponte: prazo (ms desde 1970), quantas telas e qual está sendo vista (0 = principal) */
export interface ScreenSession {
  until: number
  screens: number
  screen: number
}

/** Confere o screen do /api/pc (a ponte pode ser de outra versão): só booleano `true` liga e a contagem fica de 1 a 4 */
export function parseScreenInfo(raw: unknown): ScreenInfo {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const count = typeof r.count === 'number' && Number.isInteger(r.count) && r.count >= 1 && r.count <= 4 ? r.count : 1
  return { enabled: r.enabled === true, count }
}

/** Confere a resposta de start e switch ({ until, screens, screen }); fora do formato = null */
export function parseScreenSession(raw: unknown): ScreenSession | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const until = typeof r.until === 'number' && Number.isFinite(r.until) && r.until > 0 ? r.until : null
  const screens = typeof r.screens === 'number' && Number.isInteger(r.screens) && r.screens >= 1 && r.screens <= 4 ? r.screens : null
  const screen = typeof r.screen === 'number' && Number.isInteger(r.screen) && r.screen >= 0 ? r.screen : null
  if (until === null || screens === null || screen === null || screen >= screens) return null
  return { until, screens, screen }
}

export type ScreenError =
  | 'network'
  | 'revoked'
  | 'owner'
  | 'closed'
  | 'apioff'
  | 'off'
  | 'game'
  | 'busy'
  | 'limit'
  | 'stopped'
  | 'locked'
  | 'capture'
  | 'timeout'
  | 'invalid'
  | 'failed'
  | 'server'

/**
 * Resposta de erro de /api/screen/* -> motivo. 409: fechado, desligada, jogo, tela-desligada, ocupada, parada, bloqueada, falhou ·
 * 429: limite (6 sessões em 10 min) · 502: captura ou host · 504: velho ou sem-resposta · 400/413: pedido recusado
 */
export function screenErrorKind(status: number, error: unknown): ScreenError {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 409) {
    if (error === 'fechado') return 'closed'
    if (error === 'desligada') return 'apioff'
    if (error === 'jogo') return 'game'
    if (error === 'tela-desligada') return 'off'
    if (error === 'ocupada') return 'busy'
    if (error === 'parada') return 'stopped'
    if (error === 'bloqueada') return 'locked'
    return 'failed'
  }
  if (status === 429) return 'limit'
  if (status === 502) return error === 'captura' ? 'capture' : 'server'
  if (status === 504) return 'timeout'
  if (status === 400 || status === 413) return 'invalid'
  return 'server'
}

export const SCREEN_ERROR_TEXT: Record<ScreenError, string> = {
  network: ERROR_TEXT.network,
  revoked: ERROR_TEXT.revoked,
  owner: ERROR_TEXT.owner,
  closed: 'O notch está fechado no PC. Abra o notch para ver a tela.',
  apioff: 'A API local está desligada. No PC: Ajustes › Sobre › API local (scripts e atalhos).',
  off: 'No PC, "Deixar o celular ver a tela" está desligado (Ajustes › Celular).',
  game: 'A tela não pode ser vista no Modo Jogo, em tela cheia nem com anti-cheat aberto.',
  busy: 'Outro aparelho está vendo a tela agora.',
  limit: 'Muitas sessões seguidas. Espere alguns minutos.',
  stopped: 'Encerrada no PC.',
  locked: 'PC bloqueado.',
  capture: 'O PC não conseguiu capturar a tela agora. Tente de novo.',
  timeout: 'O notch não respondeu a tempo. Veja se o PC está travado.',
  invalid: 'O notch recusou o pedido.',
  failed: 'O notch não conseguiu abrir a tela agora. Tente de novo.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Motivos que fecham a sessão para sempre (precisa de "Continuar vendo" = sessão nova com aviso novo no PC) */
export const ENDING_ERRORS: readonly ScreenError[] = ['stopped', 'revoked', 'owner', 'closed', 'apioff', 'off', 'game', 'busy']

/** Depois de mostrar um quadro, espera isto para pedir o próximo (a ponte não deixa menos de 300 ms; 2 quadros por segundo no máximo) */
export const FRAME_GAP_MS = 500
/** Sem mudança (204) ou PC bloqueado: espera um pouco mais */
export const SAME_GAP_MS = 500
export const LOCKED_GAP_MS = 1000
/** Rede ruim: tenta de novo depois disto e desiste na 4ª falha seguida */
export const RETRY_MS = 1500
export const MAX_FAILS = 4

export type FrameStep =
  | { kind: 'show'; delay: number }
  | { kind: 'same'; delay: number }
  | { kind: 'locked'; delay: number }
  | { kind: 'retry'; delay: number }
  | { kind: 'end'; error: ScreenError }

/**
 * O que fazer com a resposta de GET /api/screen/frame: 200 com JPEG mostra · 204 igual ao anterior · 409 bloqueada fica esperando ·
 * 429 ocupado (quadro anterior ainda andando) e 502 captura tentam de novo · rede ruim tenta de novo até MAX_FAILS · o resto encerra
 */
export function frameStep(status: number, error: unknown, contentType: string | null, fails: number): FrameStep {
  if (status === 200) return /^image\/jpeg\b/i.test(contentType ?? '') ? { kind: 'show', delay: FRAME_GAP_MS } : { kind: 'end', error: 'server' }
  if (status === 204) return { kind: 'same', delay: SAME_GAP_MS }
  const kind = screenErrorKind(status, error)
  if (kind === 'locked') return { kind: 'locked', delay: LOCKED_GAP_MS }
  if (status === 429 && error === 'ocupado') return { kind: 'retry', delay: 300 }
  if (kind === 'network' || kind === 'capture' || kind === 'timeout') return fails + 1 >= MAX_FAILS ? { kind: 'end', error: kind } : { kind: 'retry', delay: RETRY_MS }
  return { kind: 'end', error: kind }
}

/** Zooms do visualizador */
export const ZOOMS = [1, 2, 3] as const
export type Zoom = (typeof ZOOMS)[number]

/** Quanto a imagem pode sair do centro (px) com este zoom numa caixa de `size` px: nunca deixa mostrar o fundo além da borda */
export function panLimit(zoom: number, size: number): number {
  return Math.max(0, ((zoom - 1) * size) / 2)
}

/** Posição do arrasto presa aos limites (px) */
export function clampPan(offset: number, zoom: number, size: number): number {
  const limit = panLimit(zoom, size)
  return Math.max(-limit, Math.min(limit, Number.isFinite(offset) ? offset : 0))
}

/** Segundos que faltam (nunca negativo) */
export function screenLeftSeconds(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000))
}

/** "4:31" */
export function formatLeft(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Rótulo do chip de tela: "Tela 1 (principal)", "Tela 2"... */
export function screenLabel(index: number): string {
  return index === 0 ? 'Tela 1 (principal)' : `Tela ${index + 1}`
}
