// Consulta do uso ao vivo: o host pede o número do uso ao Claude Code deste PC (claude -p /usage, sem gastar cota) a cada 30 min.
// Aqui: o estado que o host manda (usageRefreshState), os textos de Ajustes › Claude › Uso da IA e o estado do botão "Atualizar agora".
// Funções puras (sem React, sem relógio): a hora vem por parâmetro. Formato da mensagem em CONTRATOS.md §2.3.
import { formatAgoShort, type Tone } from './integration'

export type RefreshStateName = 'idle' | 'running' | 'paused' | 'waiting' | 'error'
/** Por que a consulta está parada (paused) ou esperando (waiting: fresh = leitura recente, starting = ainda não fez a primeira) */
export type RefreshReason = 'game' | 'fullscreen' | 'anticheat' | 'battery' | 'fresh' | 'starting'
export type RefreshError = 'missing' | 'signature' | 'login' | 'version' | 'spent' | 'timeout' | 'failed'

export interface UsageRefreshState {
  /** o claude.exe foi achado e tem a assinatura da Anthropic */
  available: boolean
  /** "Consultar o uso sozinho" ligado */
  auto: boolean
  state: RefreshStateName
  reason: RefreshReason | null
  error: RefreshError | null
  /** última consulta que deu certo, última tentativa e próxima (ms) */
  lastOkAt: number | null
  lastTryAt: number | null
  nextAt: number | null
  /** quando o login do Claude Code vence (ms); só a data, o resto do login nunca chega aqui */
  loginEndsAt: number | null
}

/** Espera mínima entre duas consultas pelo botão (igual à do host) */
export const REFRESH_LOCK_MS = 60_000
/** Só avisa que o login vai vencer nos últimos 7 dias */
export const LOGIN_WARN_DAYS = 7

const DAY_MS = 86_400_000
const STATES: readonly RefreshStateName[] = ['idle', 'running', 'paused', 'waiting', 'error']
const REASONS: readonly RefreshReason[] = ['game', 'fullscreen', 'anticheat', 'battery', 'fresh', 'starting']
const ERRORS: readonly RefreshError[] = ['missing', 'signature', 'login', 'version', 'spent', 'timeout', 'failed']

function oneOf<T extends string>(value: unknown, list: readonly T[]): T | null {
  return typeof value === 'string' && (list as readonly string[]).includes(value) ? (value as T) : null
}

function time(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : null
}

/** Mensagem do host -> estado, ou null se vier torta (campo que falta ou de tipo errado) */
export function parseUsageRefreshState(raw: unknown): UsageRefreshState | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const state = oneOf(o.state, STATES)
  if (!state || typeof o.available !== 'boolean' || typeof o.auto !== 'boolean') return null
  return {
    available: o.available,
    auto: o.auto,
    state,
    reason: oneOf(o.reason, REASONS),
    error: oneOf(o.error, ERRORS),
    lastOkAt: time(o.lastOkAt),
    lastTryAt: time(o.lastTryAt),
    nextAt: time(o.nextAt),
    loginEndsAt: time(o.loginEndsAt),
  }
}

/** Hora do dia, "HH:mm" (hora local) */
export function formatClock(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Cor da linha de estado: as mesmas da saúde da integração (integration.ts › TONE_COLOR) */
export type RefreshTone = Tone

const PAUSE_TEXT: Record<'game' | 'fullscreen' | 'anticheat' | 'battery', string> = {
  game: 'Modo Jogo',
  fullscreen: 'tela cheia',
  anticheat: 'anti-cheat aberto',
  battery: 'bateria abaixo de 20%',
}

const ERROR_TEXT: Record<'missing' | 'signature' | 'login' | 'version' | 'spent', string> = {
  login: 'O Claude Code deste PC não está logado (rode claude no terminal e entre)',
  missing: 'Claude Code não encontrado neste PC',
  signature: 'O claude.exe achado não tem a assinatura da Anthropic',
  version: 'Este Claude Code não consulta o uso sem abrir (atualize)',
  spent: 'A consulta chamou o modelo e foi desligada por segurança',
}

/** A linha de estado: "Última consulta há 12 min · próxima às 10:42", "Pausada: Modo Jogo", o erro em palavras... */
export function refreshStatusText(s: UsageRefreshState, now: number): { text: string; tone: RefreshTone } {
  if (s.state === 'running') return { text: 'Consultando o Claude Code…', tone: 'idle' }
  if (s.state === 'paused' && s.reason && s.reason in PAUSE_TEXT) return { text: `Pausada: ${PAUSE_TEXT[s.reason as keyof typeof PAUSE_TEXT]}`, tone: 'warn' }
  if (s.state === 'error' && s.error) {
    if (s.error === 'timeout' || s.error === 'failed') {
      return { text: s.nextAt ? `Falhou; tenta de novo às ${formatClock(s.nextAt)}` : 'Falhou', tone: 'warn' }
    }
    return { text: ERROR_TEXT[s.error], tone: 'bad' }
  }
  const last = s.lastOkAt === null ? 'Ainda sem consulta' : `Última consulta ${formatAgoShort(Math.max(0, now - s.lastOkAt))}`
  if (!s.auto) return { text: `${last} · consulta sozinha desligada`, tone: 'idle' }
  if (s.nextAt === null) return { text: last, tone: s.lastOkAt === null ? 'idle' : 'good' }
  if (s.reason === 'starting' && s.lastOkAt === null) return { text: `Primeira consulta às ${formatClock(s.nextAt)}`, tone: 'idle' }
  return { text: `${last} · próxima às ${formatClock(s.nextAt)}`, tone: s.lastOkAt === null ? 'idle' : 'good' }
}

/** Aviso de login perto de vencer (últimos 7 dias); null se não vence logo, já venceu (aí o host manda o erro de login) ou não se sabe */
export function loginWarning(s: UsageRefreshState, now: number): string | null {
  if (s.loginEndsAt === null) return null
  const left = s.loginEndsAt - now
  if (left <= 0 || left > LOGIN_WARN_DAYS * DAY_MS) return null
  const days = Math.max(1, Math.ceil(left / DAY_MS))
  return `Login do Claude Code vence em ${days} ${days === 1 ? 'dia' : 'dias'} (rode claude auth login)`
}

/** Quanto falta (ms) para o botão voltar depois da última tentativa; 0 = livre */
export function refreshLockLeft(s: UsageRefreshState, now: number): number {
  if (s.lastTryAt === null) return 0
  return Math.max(0, s.lastTryAt + REFRESH_LOCK_MS - now)
}

/** O botão "Atualizar agora": rótulo, se está travado e por quê (dica) */
export function refreshButton(s: UsageRefreshState, now: number): { label: string; disabled: boolean; title: string } {
  const label = 'Atualizar agora'
  const title = 'Pede o número ao Claude Code deste PC agora (não gasta cota)'
  if (s.state === 'running') return { label: 'Consultando…', disabled: true, title }
  if (s.state === 'paused' && (s.reason === 'game' || s.reason === 'anticheat')) {
    return { label, disabled: true, title: s.reason === 'game' ? 'Não consulta no Modo Jogo' : 'Não consulta com anti-cheat aberto' }
  }
  if (s.error === 'spent' || s.error === 'signature') return { label, disabled: true, title: ERROR_TEXT[s.error] }
  if (refreshLockLeft(s, now) > 0) return { label, disabled: true, title: 'Espere 1 min entre duas consultas' }
  return { label, disabled: false, title }
}
