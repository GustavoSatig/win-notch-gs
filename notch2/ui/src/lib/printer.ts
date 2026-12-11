// Impressora 3D (OctoPrint): estado, avisos e textos da tela Note › Impressora.
// O host faz as chamadas e manda a mensagem printer (em inglês); a chave de API fica só no host (aqui só existe hasKey).
// Puro (sem React): roda no node --test.

export type PrinterStatus = 'off' | 'unconfigured' | 'connecting' | 'ok' | 'disconnected' | 'auth' | 'unreachable'
/** null com 'unconfigured' = o octoprint.json não existe */
export type PrinterConfigError = 'json' | 'url' | 'key' | 'tooBig' | null
export type PrinterNetError = 'offline' | 'timeout' | 'dns' | 'refused' | 'tls' | 'redirect' | 'badResponse' | 'tooLarge' | 'network' | null
export type PrinterPhase = 'operational' | 'printing' | 'paused' | 'error' | 'other'
export type PrinterActionError = 'refused' | 'busy' | 'printing' | 'offline' | 'auth' | 'timeout' | 'network' | 'failed'

/** °C com 1 casa, finito entre -50 e 500 */
export interface PrinterTemp {
  actual: number | null
  target: number | null
}

export interface PrinterNotice {
  /** estável: o mesmo aviso tem sempre o mesmo id (a interface lembra os já vistos) */
  id: string
  kind: 'hotIdle' | 'finished'
  /** ISO */
  at: string
  paused: boolean
  /** minutos aquecida e parada (hotIdle) */
  minutes: number | null
  /** duração da impressão em segundos (finished) */
  printTime: number | null
  /** alvos no momento do aviso, °C (hotIdle) */
  tool: number | null
  bed: number | null
}

export interface PrinterAction {
  kind: 'cool'
  state: 'running' | 'ok' | 'error'
  error: PrinterActionError | null
  /** ISO */
  at: string
}

export interface PrinterState {
  status: PrinterStatus
  name: string
  configPath: string
  /** modelo do octoprint.json (só com status 'unconfigured') */
  template: string | null
  configError: PrinterConfigError
  hasKey: boolean
  hasFallback: boolean
  endpoint: 'primary' | 'fallback' | null
  netError: PrinterNetError
  version: string | null
  phase: PrinterPhase | null
  stateText: string | null
  /** 0–100 */
  progress: number | null
  /** segundos */
  timeLeft: number | null
  printTime: number | null
  file: string | null
  tool: PrinterTemp
  bed: PrinterTemp
  /** ISO: desde quando está aquecida e parada (null = não está) */
  hotSince: string | null
  /** aviso depois de quantos minutos aquecida e parada */
  hotMinutes: number
  updatedAt: string | null
  checking: boolean
  action: PrinterAction | null
  notice: PrinterNotice | null
}

const STATUSES: PrinterStatus[] = ['off', 'unconfigured', 'connecting', 'ok', 'disconnected', 'auth', 'unreachable']
const CONFIG_ERRORS: Exclude<PrinterConfigError, null>[] = ['json', 'url', 'key', 'tooBig']
const NET_ERRORS: Exclude<PrinterNetError, null>[] = ['offline', 'timeout', 'dns', 'refused', 'tls', 'redirect', 'badResponse', 'tooLarge', 'network']
const PHASES: PrinterPhase[] = ['operational', 'printing', 'paused', 'error', 'other']
const ACTION_ERRORS: PrinterActionError[] = ['refused', 'busy', 'printing', 'offline', 'auth', 'timeout', 'network', 'failed']

/** Antes da primeira mensagem do host, ou com o módulo desligado */
export const EMPTY_PRINTER: PrinterState = {
  status: 'off',
  name: 'Impressora 3D',
  configPath: '',
  template: null,
  configError: null,
  hasKey: false,
  hasFallback: false,
  endpoint: null,
  netError: null,
  version: null,
  phase: null,
  stateText: null,
  progress: null,
  timeLeft: null,
  printTime: null,
  file: null,
  tool: { actual: null, target: null },
  bed: { actual: null, target: null },
  hotSince: null,
  hotMinutes: 15,
  updatedAt: null,
  checking: false,
  action: null,
  notice: null,
}

const str = (v: unknown, max = 200): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
function oneOf<T extends string>(v: unknown, list: readonly T[]): T | null {
  return typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null
}
function parseTemp(raw: unknown): PrinterTemp {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return { actual: num(r.actual), target: num(r.target) }
}

function parseNotice(raw: unknown): PrinterNotice | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const id = str(r.id, 80)
  const kind = r.kind === 'hotIdle' || r.kind === 'finished' ? r.kind : null
  const at = str(r.at, 40)
  if (!id || !kind || !at) return null
  return { id, kind, at, paused: r.paused === true, minutes: num(r.minutes), printTime: num(r.printTime), tool: num(r.tool), bed: num(r.bed) }
}

function parseAction(raw: unknown): PrinterAction | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (r.kind !== 'cool') return null
  const state = r.state === 'running' || r.state === 'ok' || r.state === 'error' ? r.state : 'error'
  return { kind: 'cool', state, error: oneOf(r.error, ACTION_ERRORS) ?? (state === 'error' ? 'failed' : null), at: str(r.at, 40) ?? '' }
}

/** Mensagem printer do host -> estado (defensivo: lixo vira EMPTY, status desconhecido vira unreachable, número inválido vira null) */
export function parsePrinterMessage(raw: unknown): PrinterState {
  if (!raw || typeof raw !== 'object') return EMPTY_PRINTER
  const r = raw as Record<string, unknown>
  const progress = num(r.progress)
  const minutes = num(r.hotMinutes)
  return {
    status: oneOf(r.status, STATUSES) ?? 'unreachable',
    name: str(r.name, 30) ?? EMPTY_PRINTER.name,
    configPath: str(r.configPath, 300) ?? '',
    template: str(r.template, 1000),
    configError: oneOf(r.configError, CONFIG_ERRORS),
    hasKey: r.hasKey === true,
    hasFallback: r.hasFallback === true,
    endpoint: r.endpoint === 'primary' || r.endpoint === 'fallback' ? r.endpoint : null,
    netError: oneOf(r.netError, NET_ERRORS),
    version: str(r.version, 40),
    phase: oneOf(r.phase, PHASES),
    stateText: str(r.stateText, 80),
    progress: progress === null ? null : Math.max(0, Math.min(100, progress)),
    timeLeft: num(r.timeLeft),
    printTime: num(r.printTime),
    file: str(r.file, 80),
    tool: parseTemp(r.tool),
    bed: parseTemp(r.bed),
    hotSince: str(r.hotSince, 40),
    hotMinutes: minutes === null ? EMPTY_PRINTER.hotMinutes : Math.max(1, Math.min(240, Math.round(minutes))),
    updatedAt: str(r.updatedAt, 40),
    checking: r.checking === true,
    action: parseAction(r.action),
    notice: parseNotice(r.notice),
  }
}

// ---------- Textos ----------

const PHASE_LABEL: Record<PrinterPhase, string> = { operational: 'Pronta', printing: 'Imprimindo', paused: 'Pausada', error: 'Erro', other: '' }
const STATE_TEXT_LABEL: Record<string, string> = { pausing: 'Pausando', cancelling: 'Cancelando', finishing: 'Finalizando', finalizing: 'Finalizando' }

/** Estado em português; o texto original do OctoPrint fica na dica. phase null = desconectada */
export function phaseLabel(phase: PrinterPhase | null, stateText: string | null): string {
  if (phase === null) return 'Desconectada'
  const special = stateText ? STATE_TEXT_LABEL[stateText.trim().toLowerCase()] : undefined
  if (special) return special
  return PHASE_LABEL[phase] || stateText || 'Em outro estado'
}

/** "1 h 02 min", "12 min", "menos de 1 min"; null = "–" */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '–'
  const min = Math.floor(seconds / 60)
  if (min < 1) return 'menos de 1 min'
  if (min < 60) return `${min} min`
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`
}

const deg = (n: number): string => `${String(n).replace('.', ',')}°`

/** "209,8° → 210°" (alvo ligado), "24,1°" (alvo 0 ou sem alvo) e "–" (sem leitura) */
export function formatTemp(t: PrinterTemp): string {
  if (t.actual === null) return '–'
  if (t.target === null || t.target <= 0) return deg(t.actual)
  return `${deg(t.actual)} → ${deg(t.target)}`
}

/** "agora", "há 12 s", "há 2 min", "há 1 h"; sem leitura = "sem leitura" */
export function formatAge(iso: string | null, nowMs: number): string {
  if (!iso) return 'sem leitura'
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return 'sem leitura'
  const sec = Math.floor(Math.max(0, nowMs - at) / 1000)
  if (sec < 3) return 'agora'
  if (sec < 60) return `há ${sec} s`
  if (sec < 3600) return `há ${Math.floor(sec / 60)} min`
  return `há ${Math.floor(sec / 3600)} h`
}

/** Minutos inteiros desde hotSince (null = não está aquecida e parada) */
export function hotMinutes(hotSince: string | null, nowMs: number): number | null {
  if (!hotSince) return null
  const at = Date.parse(hotSince)
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.floor((nowMs - at) / 60_000))
}

/** Ponto do botão da aba Note: âmbar = aquecida e parada (ou pausada), azul = imprimindo, vermelho = erro ou chave recusada; sem ponto = pronta ou sem leitura */
export function printerDot(s: PrinterState): { color: string; label: string } | null {
  if (s.status === 'auth') return { color: '#F87171', label: 'chave recusada' }
  if (s.status !== 'ok') return null
  if (s.phase === 'error') return { color: '#F87171', label: 'com erro' }
  if (s.hotSince !== null) return { color: '#FBBF24', label: 'aquecida e parada' }
  if (s.phase === 'printing') return { color: '#60A5FA', label: 'imprimindo' }
  if (s.phase === 'paused') return { color: '#FBBF24', label: 'pausada' }
  return null
}

/** Dá para esfriar: OctoPrint respondendo, sem imprimir e algum alvo ligado (o host confere de novo) */
export function canCool(s: PrinterState): boolean {
  if (s.status !== 'ok' || s.phase === 'printing') return false
  return (s.tool.target ?? 0) > 0 || (s.bed.target ?? 0) > 0
}

const NET_TEXT: Record<Exclude<PrinterNetError, null>, string> = {
  offline: 'o notebook está sem rede',
  timeout: 'não respondeu em 3 s',
  dns: 'nome não encontrado (fora de casa?)',
  refused: 'conexão recusada',
  tls: 'certificado não confiável',
  redirect: 'o endereço redireciona (não sigo)',
  badResponse: 'a resposta não parece do OctoPrint',
  tooLarge: 'resposta grande demais',
  network: 'erro de rede',
}
/** Motivo da falta de resposta (sem endereço) */
export const netErrorText = (e: PrinterNetError): string => (e ? NET_TEXT[e] : '')

/** Por que a tela "Configurar a impressora" aparece (nunca mostra o conteúdo do arquivo) */
export function configErrorText(e: PrinterConfigError): string {
  switch (e) {
    case 'json':
      return 'O arquivo não é um JSON válido.'
    case 'url':
      return 'O endereço não vale: use http:// ou https:// com o endereço do OctoPrint, sem ? nem #.'
    case 'key':
      return 'Falta a chave de API (16 a 128 letras, números, _ ou -).'
    case 'tooBig':
      return 'O arquivo é grande demais (máximo 4 KB).'
    default:
      return 'O arquivo ainda não existe.'
  }
}

const ACTION_TEXT: Record<PrinterActionError, string> = {
  refused: 'Pedido recusado',
  busy: 'Outra ação está rodando: espere terminar',
  printing: 'Não dá para esfriar imprimindo',
  offline: 'A impressora está desligada ou sem conexão',
  auth: 'Chave recusada',
  timeout: 'O OctoPrint não respondeu a tempo',
  network: 'Sem resposta do OctoPrint',
  failed: 'Não deu para esfriar',
}
export const actionErrorText = (e: PrinterActionError | null): string => (e ? ACTION_TEXT[e] : ACTION_TEXT.failed)

/** "Ender 3 V3 SE aquecida e parada há 15 min" | "… pausada e aquecida há 15 min" | "Ender 3 V3 SE: impressão terminou" */
export function noticeTitle(n: PrinterNotice, name: string): string {
  if (n.kind === 'finished') return `${name}: impressão terminou`
  const min = n.minutes === null ? '' : ` há ${n.minutes} min`
  return `${name} ${n.paused ? 'pausada e aquecida' : 'aquecida e parada'}${min}`
}

/** "bico 210° · mesa 60°" | "em 2 h 14 min" */
export function noticeText(n: PrinterNotice): string {
  if (n.kind === 'finished') return n.printTime === null ? '' : `em ${formatDuration(n.printTime)}`
  const parts = []
  if (n.tool !== null && n.tool > 0) parts.push(`bico ${deg(n.tool)}`)
  if (n.bed !== null && n.bed > 0) parts.push(`mesa ${deg(n.bed)}`)
  return parts.join(' · ')
}

/** Aviso até este tempo depois de acontecer ainda aparece na tela (depois disso só fica na central) */
export const NOTICE_FRESH_MS = 10 * 60_000

/** O aviso aparece na tela agora: recente e fora do Modo Jogo */
export function shouldPeek(notice: PrinterNotice | null, nowMs: number, game: boolean): boolean {
  if (!notice || game) return false
  const at = Date.parse(notice.at)
  return Number.isFinite(at) && nowMs - at < NOTICE_FRESH_MS
}

const SEEN_MAX = 20
/** Ids já vistos, os últimos 20 (sem repetir) */
export function rememberSeen(ids: readonly string[], id: string): string[] {
  return [...ids.filter((x) => x !== id), id].slice(-SEEN_MAX)
}
