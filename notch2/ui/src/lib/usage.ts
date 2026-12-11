import { formatAgoShort } from './integration'
import { USAGE_LEVELS, type UsageLevel } from './settings'
import { forecastWindow, recordSample, type SampleStore, type UsageForecast } from './usage-forecast'

// Uso da IA (% das janelas de 5 h e da semana), lido de arquivos gravados por cada fonte (hoje: a status line do Claude Code)

// Formato do arquivo de cada fonte (uso/<fonte>.json): src/contracts/files.ts
import type { RawUsageFile, RawUsageWindow } from '../contracts/files'
export type { RawUsageFile, RawUsageWindow }

export interface UsageWindow {
  id: string
  label: string
  /** % usado, inteiro */
  percent: number
  /** % usado sem arredondar (o cache vem com 0,1); a previsão usa este */
  exact: number
  /** quando a janela recomeça (ms); null = sem horário */
  resetsAt: number | null
  /** previsão da cota (preenchida pelo useUsage); null/ausente = sem previsão */
  forecast?: UsageForecast | null
}

export type UsageVia = 'cache' | 'desktop' | 'statusline'

export interface UsageSource {
  id: string
  name: string
  /** de onde veio a leitura */
  via: UsageVia
  /** última leitura (ms) */
  updatedAt: number
  /** leitura velha (mais de 1 h) */
  stale: boolean
  windows: UsageWindow[]
}

/** Como está a status line do Claude Code (lida do ~/.claude/settings.json pelo host) */
export interface StatusLineState {
  state: 'ours' | 'chained' | 'other' | 'none' | 'error'
  detail?: string
}

/** Aviso de uso na tela: nível atingido por uma janela de uma fonte */
export interface UsageAlert {
  key: string
  sourceName: string
  windowLabel: string
  percent: number
  level: UsageLevel
  resetsAt: number | null
  /** quando o aviso foi dado (ms) */
  at: number
}

export const STALE_MS = 60 * 60_000 // leitura sem atualização há mais que isso fica esmaecida ("pode estar desatualizado")
const SOURCE_ID = /^[a-z0-9-]{1,32}$/
const MAX_SOURCES = 8
const MAX_PERCENT = 999

/** Cor pelo % usado: verde até 49, amarelo até 74, laranja até 89, vermelho a partir de 90 */
export function levelColor(percent: number): string {
  return percent < 50 ? '#34D399' : percent < 75 ? '#FBBF24' : percent < 90 ? '#FB923C' : '#F87171'
}

// Valida os arquivos, tira janelas que já recomeçaram e fontes sem janela. O Claude vem primeiro
export function parseUsageSources(raw: RawUsageFile[], now: number): UsageSource[] {
  const sources: UsageSource[] = []
  for (const file of raw.slice(0, MAX_SOURCES)) {
    if (!file || typeof file.fonte !== 'string' || !SOURCE_ID.test(file.fonte) || !Array.isArray(file.janelas)) continue
    const updatedAt = Date.parse(file.atualizado)
    if (!Number.isFinite(updatedAt)) continue
    const windows: UsageWindow[] = []
    for (const w of file.janelas) {
      if (!w || typeof w.id !== 'string' || typeof w.uso !== 'number' || !Number.isFinite(w.uso)) continue
      const back = w.volta ? Date.parse(w.volta) : NaN
      if (Number.isFinite(back) && back <= now) continue // janela já recomeçou: leitura não vale mais
      windows.push({
        id: w.id,
        label: typeof w.rotulo === 'string' && w.rotulo ? w.rotulo : w.id,
        percent: Math.min(MAX_PERCENT, Math.max(0, Math.round(w.uso))),
        exact: Math.min(MAX_PERCENT, Math.max(0, w.uso)),
        resetsAt: Number.isFinite(back) ? back : null,
      })
    }
    if (!windows.length) continue
    sources.push({ id: file.fonte, name: typeof file.nome === 'string' && file.nome ? file.nome : file.fonte, updatedAt, via: file.via === 'cache' ? 'cache' : file.via === 'desktop' ? 'desktop' : 'statusline', stale: now - updatedAt > STALE_MS, windows })
  }
  return sources.sort((a, b) => Number(b.id === 'claude') - Number(a.id === 'claude') || a.name.localeCompare(b.name))
}

/** Guarda a leitura de cada janela como amostra e preenche a previsão (muda as janelas recebidas). A mesma leitura vista de novo não duplica a amostra */
export function applyForecast(sources: UsageSource[], store: SampleStore, now: number): UsageSource[] {
  for (const s of sources) {
    for (const w of s.windows) {
      const samples = recordSample(store, { source: s.id, window: w.id, at: s.updatedAt, pct: w.exact, resetsAt: w.resetsAt })
      w.forecast = forecastWindow(w, samples, now)
    }
  }
  return sources
}

export interface WorstWindow {
  source: UsageSource
  window: UsageWindow
}

/** Janela com mais uso entre todas as fontes (leituras velhas só valem se não houver nenhuma recente) */
export function worstWindow(sources: UsageSource[]): WorstWindow | null {
  const fresh = sources.filter((s) => !s.stale)
  let best: WorstWindow | null = null
  for (const source of fresh.length ? fresh : sources) {
    for (const window of source.windows) if (!best || window.percent > best.window.percent) best = { source, window }
  }
  return best
}

/** Texto curto da janela no cabeçalho do painel: 5h, sem, gasto */
export function shortLabel(w: UsageWindow): string {
  return w.id === '5h' ? '5h' : w.id === 'semana' ? 'sem' : w.id === 'gasto' ? 'gasto' : w.label
}

const hm = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** Quando a janela recomeça: "às 17:00", "amanhã às 10:00", "sex às 10:00" (vazio sem horário) */
export function formatReturn(resetsAt: number | null, now: number): string {
  if (resetsAt === null) return ''
  const at = new Date(resetsAt)
  const today = new Date(now)
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((startOf(at) - startOf(today)) / 86_400_000)
  if (days <= 0) return `às ${hm(at)}`
  if (days === 1) return `amanhã às ${hm(at)}`
  const weekday = at.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  return `${weekday} às ${hm(at)}`
}

/** Duração em texto curto: "45 min", "1 h 20", "2 h", "2 d 3 h" (arredonda para o minuto, no mínimo 1; a partir de 24 h, para a hora) */
export function formatSpan(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) {
    const rest = minutes % 60
    return rest ? `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}` : `${minutes / 60} h`
  }
  const hours = Math.round(minutes / 60)
  const rest = hours % 24
  return rest ? `${Math.floor(hours / 24)} d ${rest} h` : `${hours / 24} d`
}

/** Linha da previsão da janela: "No ritmo atual acaba em ~1 h 20 (às 15:40)"; vazio sem previsão */
export function forecastText(w: UsageWindow, now: number): string {
  const f = w.forecast
  if (!f) return ''
  if (f.state === 'measuring') return 'Medindo o ritmo…'
  if (f.state === 'lasts') return 'No ritmo atual dura até voltar'
  if (f.state === 'exhausted') {
    const back = formatReturn(w.resetsAt, now)
    return back ? `Esgotado · volta ${back}` : 'Esgotado'
  }
  if (f.at === null) return ''
  const left = f.at - now
  return `No ritmo atual acaba em ${left < 60_000 ? 'menos de 1 min' : `~${formatSpan(left)}`} (${formatReturn(f.at, now)})`
}

/** Em que o ritmo da previsão se baseia ("ritmo da última hora"); vazio quando não há ritmo (esgotado, medindo) */
export function forecastBasis(w: UsageWindow): string {
  const f = w.forecast
  if (!f || f.state === 'exhausted' || f.state === 'measuring') return ''
  if (f.basis === 'window') return 'ritmo desde o início da janela'
  return w.id === 'semana' ? 'ritmo das últimas 24 h' : 'ritmo da última hora'
}

const URGENT_MS = 60 * 60_000 // falta menos que isso para acabar: vermelho

/**
 * Cor da linha da previsão: acaba antes de voltar = âmbar, ou vermelho se falta menos de 1 h; dura até voltar = cor do %.
 * Esgotado, medindo e sem previsão = null (cinza da linha)
 */
export function forecastColor(w: UsageWindow, now: number): string | null {
  const f = w.forecast
  if (!f) return null
  if (f.state === 'lasts') return levelColor(w.percent)
  if (f.state === 'runsOut' && f.at !== null) return f.at - now < URGENT_MS ? levelColor(90) : levelColor(50) // vermelho e âmbar do levelColor
  return null
}

/** Previsão com a base do ritmo, para a dica: "No ritmo atual dura até voltar · ritmo da última hora" (vazio sem previsão) */
export function forecastTitle(w: UsageWindow, now: number): string {
  const text = forecastText(w, now)
  const basis = forecastBasis(w)
  return text && basis ? `${text} · ${basis}` : text
}

/** Maior nível dos Ajustes que o % já alcançou (null = nenhum) */
export function reachedLevel(percent: number, levels: UsageLevel[]): UsageLevel | null {
  let reached: UsageLevel | null = null
  for (const level of USAGE_LEVELS) if (levels.includes(level) && percent >= level) reached = level
  return reached
}

/** Texto do aviso: "Claude · 5 h em 76%" e, abaixo, "volta às 17:00" */
export function alertTitle(a: Pick<UsageAlert, 'sourceName' | 'windowLabel' | 'percent'>): string {
  return `${a.sourceName} · ${a.windowLabel} em ${a.percent}%`
}

/** Dica completa do uso (uma janela por linha) */
export function usageTooltip(sources: UsageSource[], now: number): string {
  const lines = ['Uso da IA']
  for (const s of sources) {
    for (const w of s.windows) {
      const back = formatReturn(w.resetsAt, now)
      lines.push(`${s.name} · ${w.label}: ${w.percent}%${back ? ` (volta ${back})` : ''}`)
      const forecast = forecastTitle(w, now)
      if (forecast) lines.push(`    ${forecast}`)
    }
    if (s.via === 'cache') lines.push(`${s.name}: lido do Claude Code ${formatAgoShort(now - s.updatedAt)}`)
    if (s.via === 'desktop') lines.push(`${s.name}: lido do Claude Desktop ${formatAgoShort(now - s.updatedAt)}`)
    if (s.stale) lines.push(`${s.name}: pode estar desatualizado (leitura de ${Math.max(1, Math.round((now - s.updatedAt) / 3_600_000))} h atrás)`)
  }
  return lines.join('\n')
}
