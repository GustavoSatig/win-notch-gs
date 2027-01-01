// Lógica pura de "Controlar o PC" na PWA (testada em tools/testes/phone.test.mjs): estado do PC (GET /api/pc), cota do Claude,
// corpo e erros do POST /api/action. O celular só escolhe um id da lista da ponte (e o volume de 0 a 100); nada de texto livre.
import { ERROR_TEXT } from './phone-logic'
import { parseScreenInfo, type ScreenInfo } from './screen-logic'

export type PowerMode = 'efficiency' | 'balanced' | 'performance' | 'custom'
export type AvellMode = 'Office' | 'Balance' | 'Turbo'
export interface PcBattery {
  pct: number
  plugged: boolean
  charging: boolean
}
export interface PcState {
  cpu: number | null
  ram: number | null
  battery: PcBattery | null
  volume: number | null
  /** mudo da saída de som; null = não deu para ler */
  muted: boolean | null
  /** mudo do microfone; null = sem microfone */
  micMuted: boolean | null
  /** modo de energia do Windows; null onde há a Avell (lá valem os perfis dela) */
  powerMode: PowerMode | null
  /** perfil da Avell Custom Control; null = este PC não é Avell */
  avell: { mode: AvellMode | null; busy: boolean } | null
  /** o script do Modo Jogo está rodando agora */
  gameBusy: boolean
  /** o PC pode ligar o Modo Jogo (capacidade gameMode; falsa com o pacote Jogos desligado). Campo ausente = pode */
  canGame: boolean
  /** contagem de 15 s de suspender, reiniciar, desligar ou sair em andamento no PC (o `until` é ISO UTC); null = nenhuma */
  pendingPower: PendingPower | null
  /** "Ver a tela": o ajuste do PC está ligado e quantas telas ele tem (screen-logic.ts) */
  screen: ScreenInfo
  /** atalho rodando agora no PC (ou terminado há 5 s); null = nenhum */
  shortcut: ShortcutProgress | null
  /** "Touchpad e teclado": o ajuste do PC está ligado (touchpad.tsx) */
  touchpad: boolean
  /** VPNs de cliente ligadas no PC (o Tailscale não conta): só a quantidade, nunca nome de VPN, perfil ou túnel; null = o host não lê VPN */
  vpn: { active: number } | null
}
/** Andamento de um atalho: "passo 2 de 4"; `error` quando ele parou */
export interface ShortcutProgress {
  id: string
  step: number
  total: number
  error: 'falhou' | 'jogo' | 'modulo' | null
  /** já terminou (a ponte guarda o fim por 5 s) */
  done: boolean
}
/** Energia que o celular pediu e que ainda não passou da contagem do notch */
export interface PendingPower {
  action: 'sleep' | 'restart' | 'shutdown' | 'signout'
  until: string
}
export interface UsageWindow {
  id: '5h' | 'semana' | 'gasto'
  label: string
  used: number
  resetsAt: string | null
}
export interface UsageAccount {
  plan: string
  windows: UsageWindow[]
}
/** fechado = notch fechado · desligada = API local desligada nos Ajustes do PC · sem-resposta = o notch não respondeu · host = resposta fora do formato */
export type PcProblem = 'fechado' | 'desligada' | 'sem-resposta' | 'host'
export interface PcData {
  pc: PcState | null
  problem: PcProblem | null
  accounts: UsageAccount[]
}

const PROBLEMS: readonly string[] = ['fechado', 'desligada', 'sem-resposta', 'host']
const POWER_MODES: readonly string[] = ['efficiency', 'balanced', 'performance', 'custom']
const AVELL_MODES: readonly string[] = ['Office', 'Balance', 'Turbo']
const USAGE_IDS: readonly string[] = ['5h', 'semana', 'gasto']

const pct = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null)
const flag = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null)

function parsePcState(raw: unknown): PcState | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const bat = r.battery && typeof r.battery === 'object' ? (r.battery as Record<string, unknown>) : null
  const av = r.avell && typeof r.avell === 'object' ? (r.avell as Record<string, unknown>) : null
  const batPct = bat ? pct(bat.pct) : null
  return {
    cpu: pct(r.cpu),
    ram: pct(r.ram),
    battery: bat && batPct !== null ? { pct: batPct, plugged: bat.plugged === true, charging: bat.charging === true } : null,
    volume: pct(r.volume),
    muted: flag(r.muted),
    micMuted: flag(r.micMuted),
    powerMode: typeof r.powerMode === 'string' && POWER_MODES.includes(r.powerMode) ? (r.powerMode as PowerMode) : null,
    avell: av ? { mode: typeof av.mode === 'string' && AVELL_MODES.includes(av.mode) ? (av.mode as AvellMode) : null, busy: av.busy === true } : null,
    gameBusy: r.gameBusy === true,
    canGame: r.canGame !== false,
    pendingPower: parsePendingPower(r.pendingPower),
    screen: parseScreenInfo(r.screen),
    shortcut: parseShortcutProgress(r.shortcut),
    touchpad: r.touchpad === true,
    vpn: parseVpnState(r.vpn),
  }
}

/** { active } da ponte -> VPNs ligadas; inteiro de 0 a 20, qualquer outra coisa = null */
function parseVpnState(raw: unknown): { active: number } | null {
  if (!raw || typeof raw !== 'object') return null
  const active = (raw as Record<string, unknown>).active
  return typeof active === 'number' && Number.isInteger(active) && active >= 0 && active <= 20 ? { active } : null
}

/** { id, step, total, error } da ponte -> andamento do atalho; fora do formato = null */
function parseShortcutProgress(raw: unknown): ShortcutProgress | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 8 ? v : null)
  const step = int(r.step)
  const total = int(r.total)
  if (typeof r.id !== 'string' || !/^[a-z0-9]{8}$/.test(r.id) || step === null || total === null || step > total) return null
  return { id: r.id, step, total, error: r.error === 'falhou' || r.error === 'jogo' || r.error === 'modulo' ? r.error : null, done: r.done === true }
}

const POWER_KINDS: readonly string[] = ['sleep', 'restart', 'shutdown', 'signout']

/** { action, until } da ponte -> contagem pendente; ação fora da lista ou hora que não é data = null */
function parsePendingPower(raw: unknown): PendingPower | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.action !== 'string' || !POWER_KINDS.includes(r.action) || typeof r.until !== 'string' || !Number.isFinite(Date.parse(r.until))) return null
  return { action: r.action as PendingPower['action'], until: r.until }
}

function parseAccounts(raw: unknown): UsageAccount[] {
  const list = raw && typeof raw === 'object' ? (raw as { accounts?: unknown }).accounts : null
  if (!Array.isArray(list)) return []
  const out: UsageAccount[] = []
  for (const item of list.slice(0, 4)) {
    if (!item || typeof item !== 'object') continue
    const a = item as Record<string, unknown>
    const windows: UsageWindow[] = []
    for (const w of Array.isArray(a.windows) ? a.windows.slice(0, 6) : []) {
      if (!w || typeof w !== 'object') continue
      const v = w as Record<string, unknown>
      const used = typeof v.used === 'number' && Number.isFinite(v.used) ? Math.max(0, Math.min(100, v.used)) : null
      if (typeof v.id !== 'string' || !USAGE_IDS.includes(v.id) || used === null) continue
      windows.push({ id: v.id as UsageWindow['id'], label: typeof v.label === 'string' ? v.label.slice(0, 20) : v.id, used, resetsAt: typeof v.resetsAt === 'string' && Number.isFinite(Date.parse(v.resetsAt)) ? v.resetsAt : null })
    }
    if (windows.length) out.push({ plan: typeof a.plan === 'string' ? a.plan.slice(0, 24) : '', windows })
  }
  return out
}

/** Confere o corpo de GET /api/pc (a ponte pode ser de outra versão): o que não bate vira null ou some */
export function parsePc(raw: unknown): PcData | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const problem = typeof r.problem === 'string' && PROBLEMS.includes(r.problem) ? (r.problem as PcProblem) : null
  const pc = parsePcState(r.pc)
  if (!pc && !problem) return null
  return { pc: problem ? null : pc, problem: pc ? null : problem, accounts: parseAccounts(r.claude) }
}

/** O que a ponte aceita no POST /api/action (CONTRATOS §9; a lista de verdade fica na ponte e no host) */
export type ControlAction =
  | 'media.playPause'
  | 'media.next'
  | 'media.previous'
  | 'sound.muteToggle'
  | 'sound.volume'
  | 'mic.muteToggle'
  | 'game.on'
  | 'game.off'
  | 'power.efficiency'
  | 'power.balanced'
  | 'power.performance'
  | 'avell.office'
  | 'avell.balance'
  | 'avell.turbo'
  | 'windows.lock'
  | 'tailscale.down'
  // Apps e energia (parte 5): o valor é o id de 12 hex que a lista da ponte devolveu; energia e forçar levam confirm
  | 'apps.launch'
  | 'running.close'
  | 'running.kill'
  | 'pc.sleep'
  | 'pc.restart'
  | 'pc.shutdown'
  | 'pc.signout'
  | 'pc.cancel'
  // Atalhos: o valor é o id de 8 letras/números da lista GET /api/shortcuts; atalho com game.on ou windows.lock leva confirm
  | 'shortcut.run'
export interface ActionBody {
  action: ControlAction
  /** volume (0 a 100) ou id de app (texto da lista da ponte) */
  value?: number | string
  /** `game.on` (fecha apps), forçar o fim de um app e suspender/reiniciar/desligar/sair: a ponte recusa sem `confirm: true` */
  confirm?: boolean
}

/** Volume digitado no controle: inteiro de 0 a 100 */
export const clampVolume = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0)

export type ControlError = 'revoked' | 'network' | 'owner' | 'closed' | 'off' | 'game' | 'module' | 'failed' | 'busy' | 'denied' | 'limit' | 'timeout' | 'invalid' | 'server'

/** Resposta de erro do POST /api/action -> tipo de erro. 409: fechado, desligada, jogo, modulo, falhou; 429 limite; 504 velho/sem-resposta; 400/413 pedido recusado */
export function controlErrorKind(status: number, error: unknown): ControlError {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 409) return error === 'fechado' ? 'closed' : error === 'desligada' ? 'off' : error === 'jogo' ? 'game' : error === 'modulo' ? 'module' : error === 'ocupado' ? 'busy' : error === 'negado' ? 'denied' : 'failed'
  if (status === 429) return 'limit'
  if (status === 504) return 'timeout'
  if (status === 400 || status === 413) return 'invalid'
  return 'server'
}

export const CONTROL_ERROR_TEXT: Record<ControlError, string> = {
  revoked: ERROR_TEXT.revoked,
  network: ERROR_TEXT.network,
  owner: ERROR_TEXT.owner,
  closed: 'O notch está fechado no PC. Abra o notch para controlar.',
  off: 'A API local está desligada. No PC: Ajustes › Sobre › API local (scripts e atalhos).',
  game: 'No Modo Jogo só valem mídia, volume e mudo. Desligue o Modo Jogo primeiro.',
  module: 'Este PC não tem esse recurso (módulo desligado ou outro tipo de máquina).',
  failed: 'O notch não conseguiu fazer isso agora. Tente de novo.',
  busy: 'Já tem um pedido de energia em andamento no PC. Cancele esse primeiro.',
  denied: 'Esse app roda como administrador e o notch não pode forçar. Feche pelo PC.',
  limit: 'Muitos comandos seguidos. Espere alguns segundos.',
  timeout: 'O notch não respondeu a tempo. Veja se o PC está travado.',
  invalid: 'O notch recusou o comando.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Por que o estado do PC não veio (o que a pessoa faz a seguir) */
export const PROBLEM_TEXT: Record<PcProblem, string> = {
  fechado: 'O notch está fechado no PC. Abra o notch para ver e controlar.',
  desligada: CONTROL_ERROR_TEXT.off,
  'sem-resposta': 'O notch não respondeu. Veja se o PC está ligado e destravado.',
  host: 'O notch respondeu com erro. Tente de novo.',
}

/** Depois de `tailscale.down`: o PC sai da tailnet e o celular perde o acesso; só liga de novo no PC (o celular não consegue pedir) */
export const TAILSCALE_DOWN_WARNING = 'Desconectar tira este note da sua rede Tailscale. O celular só volta a alcançá-lo quando alguém ligar o Tailscale no PC.'
export const TAILSCALE_DOWN_DONE = 'Desconectado. Para ligar de novo, use o notch no PC (Ajustes › Celular ou a fileira da aba Controle).'

export const POWER_LABEL: Record<'efficiency' | 'balanced' | 'performance', string> = { efficiency: 'Eficiência', balanced: 'Equilibrado', performance: 'Desempenho' }
export const AVELL_LABEL: Record<AvellMode, string> = { Office: 'Office', Balance: 'Balance', Turbo: 'Turbo' }

/** Ícone da aba Energia: raio com o PC na tomada, bateria pelo nível fora dela, botão de ligar se o PC não tem bateria */
export type PowerTabIcon = 'power' | 'charging' | 'full' | 'medium' | 'low' | 'critical'
export function powerTabIcon(battery: PcBattery | null): PowerTabIcon {
  if (!battery) return 'power'
  if (battery.plugged) return 'charging'
  if (battery.pct >= 70) return 'full'
  if (battery.pct >= 35) return 'medium'
  if (battery.pct >= 15) return 'low'
  return 'critical'
}

/** "81% · na tomada, carregando" */
export function batteryText(battery: PcBattery): string {
  const where = battery.plugged ? (battery.charging ? 'na tomada, carregando' : 'na tomada') : 'na bateria'
  return `${battery.pct}% · ${where}`
}

/** Quanto falta para a janela da cota recomeçar: "12 min", "2 h 10 min", "1 d 4 h"; passou ou sem hora = '' */
export function resetsInText(resetsAt: string | null, now: number): string {
  const t = resetsAt ? Date.parse(resetsAt) : NaN
  if (!Number.isFinite(t) || t <= now) return ''
  const min = Math.max(1, Math.round((t - now) / 60000))
  if (min < 60) return `${min} min`
  const hours = Math.floor(min / 60)
  if (hours < 24) return `${hours} h ${String(min % 60).padStart(2, '0')} min`
  return `${Math.floor(hours / 24)} d ${hours % 24} h`
}

/** Cor da barra da cota: tranquilo, atenção, quase no limite */
export function usageTone(used: number): 'ok' | 'warn' | 'high' {
  return used >= 90 ? 'high' : used >= 70 ? 'warn' : 'ok'
}
