import { levelColor, newestClaude, type UsageSource, type UsageWindow } from './usage'

// Limite do Claude na borda: a linha de baixo da faixa e da base do dock vira a barra do % usado

/** Barra do limite: % usado (até 100), cor do nível, leitura velha (tracejada) e a dica */
export interface EdgeLimit {
  percent: number
  color: string
  stale: boolean
  title: string
}

const WINDOW_ORDER = ['5h', 'semana'] // a de 5 h; sem ela, a da semana

/**
 * Mesma leitura do chip de uso: leituras velhas só valem sem nenhuma recente; o Claude na frente das outras fontes
 * (com mais de uma conta do Claude, a de leitura mais nova: a que está sendo usada agora).
 * Sem leitura = null (a linha fica só com o brilho; nunca um 0% inventado). Janela que já recomeçou não chega aqui (parseUsageSources tira).
 */
export function edgeLimit(sources: UsageSource[], now: number): EdgeLimit | null {
  const fresh = sources.filter((s) => !s.stale)
  const recent = fresh.length ? fresh : sources
  const claude = newestClaude(recent)
  const pool = claude ? [claude] : recent
  let best: { source: UsageSource; window: UsageWindow } | null = null
  for (const id of WINDOW_ORDER) {
    for (const source of pool) {
      const window = source.windows.find((w) => w.id === id)
      if (window && (!best || window.percent > best.window.percent)) best = { source, window }
    }
    if (best) break
  }
  if (!best) return null
  const { source, window } = best
  const hours = Math.max(1, Math.round((now - source.updatedAt) / 3_600_000))
  return {
    percent: Math.max(0, Math.min(100, window.percent)),
    color: levelColor(window.percent),
    stale: source.stale,
    title: `${source.name} · ${window.label}: ${window.percent}%${source.stale ? ` · pode estar desatualizado (leitura de ${hours} h atrás)` : ''}`,
  }
}
