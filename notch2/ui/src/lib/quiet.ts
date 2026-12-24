// Silêncio: a fonte única que decide se o notch está "quieto" e o que isso muda. Funções puras (sem import de bridge nem de store):
// rodam também no node --test (tools/testes/silencio.test.mjs). O estado vivo e o localStorage ficam em lib/quiet-store.ts.
//
// Motivos, na ordem em que a tela mostra o motivo: Modo Jogo, chamada, silêncio manual, Foco do notch, Foco do Windows.
// O Modo fino NÃO entra: é aparência e continua com som (lib/surface.ts cuida dele).

export type QuietReason = 'game' | 'call' | 'manual' | 'focus' | 'windows'

/** Ordem de `QuietState.reasons`: o primeiro é o que a tela mostra */
export const QUIET_ORDER: readonly QuietReason[] = ['game', 'call', 'manual', 'focus', 'windows']

/** Silêncio ligado pela pessoa. `until` = quando acaba (ms); null = até ela desligar */
export interface ManualQuiet {
  since: number
  until: number | null
}

export interface QuietInputs {
  game: boolean
  call: boolean
  focus: boolean
  windows: boolean
}

export interface QuietState {
  /** os motivos ativos agora, na ordem de QUIET_ORDER */
  reasons: QuietReason[]
  /** o motivo que a tela mostra (o primeiro) */
  reason: QuietReason | null
  /** quando o silêncio manual acaba (ms); null = sem prazo ou não há silêncio manual */
  until: number | null
  /** nenhum som */
  muted: boolean
  /** os avisos de baixa prioridade não aparecem (vão para o sino) */
  hush: boolean
  /** esconde o texto do pedido do Claude (só em chamada: a tela pode estar compartilhada) */
  discreet: boolean
}

export const NO_INPUTS: QuietInputs = { game: false, call: false, focus: false, windows: false }

/** Uma hora, o clique do menu rápido */
export const QUIET_HOUR_MS = 60 * 60_000

/** O silêncio manual vale agora? (sem prazo vale sempre; com prazo, até o instante dele) */
export function manualActive(manual: ManualQuiet | null, now: number): manual is ManualQuiet {
  return manual !== null && (manual.until === null || manual.until > now)
}

// Colunas da tabela do plano: o que cada motivo liga. O Modo Jogo não esconde os avisos de baixa prioridade (as regras próprias do jogo ficam como estão)
const MUTES: Record<QuietReason, boolean> = { game: true, call: true, manual: true, focus: true, windows: true }
const HUSHES: Record<QuietReason, boolean> = { game: false, call: true, manual: true, focus: true, windows: true }
const DISCREETS: Record<QuietReason, boolean> = { game: false, call: true, manual: false, focus: false, windows: false }

/** O estado do silêncio agora. Vários motivos ao mesmo tempo valem pela união das colunas */
export function quietState(inputs: QuietInputs, manual: ManualQuiet | null, now: number): QuietState {
  const on: Record<QuietReason, boolean> = { game: inputs.game, call: inputs.call, manual: manualActive(manual, now), focus: inputs.focus, windows: inputs.windows }
  const reasons = QUIET_ORDER.filter((r) => on[r])
  return {
    reasons,
    reason: reasons[0] ?? null,
    until: on.manual && manual ? manual.until : null,
    muted: reasons.some((r) => MUTES[r]),
    hush: reasons.some((r) => HUSHES[r]),
    discreet: reasons.some((r) => DISCREETS[r]),
  }
}

/** Dois estados iguais (o store só avisa quem assina quando algo mudou) */
export function sameQuiet(a: QuietState, b: QuietState): boolean {
  return a.reason === b.reason && a.until === b.until && a.muted === b.muted && a.hush === b.hush && a.discreet === b.discreet && a.reasons.join() === b.reasons.join()
}

// ---------- o que fica guardado ----------

export const QUIET_STORAGE_KEY = 'notch.quiet.v1'

export interface QuietSaved {
  manual: ManualQuiet | null
  /** quando o silêncio atual começou (ms): o cartão ao sair conta os avisos retidos desde aqui */
  heldSince: number | null
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** Lê o que foi guardado. JSON torto, campo de tipo errado ou prazo que já passou = nada. O que não é número válido é descartado */
export function loadQuiet(raw: string | null, now: number): QuietSaved {
  const none: QuietSaved = { manual: null, heldSince: null }
  if (!raw) return none
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return none
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return none
  const o = data as Record<string, unknown>
  let manual: ManualQuiet | null = null
  const m = o.manual
  if (typeof m === 'object' && m !== null && !Array.isArray(m)) {
    const since = (m as Record<string, unknown>).since
    const until = (m as Record<string, unknown>).until
    if (finite(since) && (until === null || finite(until))) {
      const candidate: ManualQuiet = { since, until: until as number | null }
      if (manualActive(candidate, now)) manual = candidate
    }
  }
  const heldSince = finite(o.heldSince) && o.heldSince <= now ? o.heldSince : null
  return { manual, heldSince }
}

// ---------- avisos retidos ----------

/** Só o que o cartão ao sair precisa de um aviso do sino (tipo estrutural: lib/notices.ts não é importado aqui) */
export interface HeldCandidate {
  id: string
  held?: boolean
  /** quando chegou ao sino; sem ele vale `at` */
  heldAt?: number
  at: number
  title: string
}

/** Os avisos retidos desde `since` que ainda não foram vistos (o sino aberto marca `seenAt`) */
export function heldSinceList<T extends HeldCandidate>(notices: readonly T[], since: number | null, seenAt: number): T[] {
  if (since === null) return []
  return notices.filter((n) => n.held === true && (n.heldAt ?? n.at) >= since && (n.heldAt ?? n.at) > seenAt)
}

/** "4 avisos no silêncio · NotchAPI terminou" (o último aviso retido vai depois do ponto); null = nada a mostrar */
export function heldLine(list: readonly HeldCandidate[]): string | null {
  if (list.length === 0) return null
  const last = list.reduce((a, b) => ((b.heldAt ?? b.at) > (a.heldAt ?? a.at) ? b : a))
  return `${list.length} ${list.length === 1 ? 'aviso' : 'avisos'} no silêncio · ${last.title}`
}

/** O que cada fonte de aviso faz em silêncio: reunião só é retida no Modo Jogo; lembrete, foco e VPN nunca (são o que a pessoa marcou ou o que precisa de ação) */
export function isHeld(source: string, state: Pick<QuietState, 'hush' | 'reasons'>): boolean {
  if (source === 'reminder' || source === 'focus' || source === 'vpn') return false
  const game = state.reasons.includes('game')
  if (source === 'meeting') return game
  return state.hush || game
}

// ---------- texto ----------

const pad = (n: number) => String(n).padStart(2, '0')

/** "até 15:40" */
export function untilLabel(until: number): string {
  const d = new Date(until)
  return `até ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** O que o chip mostra: minutos que faltam ("42 min", no mínimo "1 min"); sem prazo, nada (só o ícone) */
export function chipLabel(until: number | null, now: number): string {
  if (until === null) return ''
  return `${Math.max(1, Math.ceil((until - now) / 60_000))} min`
}

/** Nome do motivo, para a dica do chip e o cabeçalho dos Avisos */
export const REASON_LABEL: Record<QuietReason, string> = {
  game: 'Modo Jogo',
  call: 'Em chamada',
  manual: 'Silêncio',
  focus: 'Foco',
  windows: 'Foco do Windows',
}

/** Linha do cabeçalho dos Avisos com o silêncio manual ligado: "até 15:40" ou "Até eu desligar" */
export function manualLine(until: number | null): string {
  return until === null ? 'Até eu desligar' : untilLabel(until)
}

/** Quanto falta para o próximo instante que muda o estado (o fim do silêncio manual), limitado a `cap` ms; null = nada agendado */
export function nextCheckIn(manual: ManualQuiet | null, now: number, cap: number): number | null {
  if (!manualActive(manual, now) || manual.until === null) return null
  return Math.min(Math.max(manual.until - now + 20, 20), cap)
}
