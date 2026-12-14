// Previsão da cota do Claude: em quanto tempo a janela (5 h ou semana) acaba no ritmo atual, ou se dura até voltar.
// Funções puras (sem React, sem relógio): a hora vem por parâmetro. As amostras ficam só em memória.

/** Como a janela está: acaba antes de voltar, dura até voltar, já acabou ou ainda sem dados para medir */
export type ForecastState = 'runsOut' | 'lasts' | 'exhausted' | 'measuring'

export interface UsageForecast {
  state: ForecastState
  /** quando a cota acaba (ms); só em runsOut */
  at: number | null
  /** ritmo da última hora (ou das últimas 24 h na semana) ou ritmo médio desde o início da janela */
  basis: 'recent' | 'window'
}

/** Uma leitura do uso: "at" é a hora da leitura (updatedAt da fonte), não a da chegada */
export interface UsageSample {
  source: string
  window: string
  at: number
  /** % usado sem arredondar */
  pct: number
  resetsAt: number | null
}

/** O que a previsão precisa de uma janela */
export interface ForecastWindow {
  id: string
  /** % usado sem arredondar */
  exact: number
  resetsAt: number | null
}

const MIN = 60_000
const HOUR = 60 * MIN

interface Rule {
  /** duração da janela */
  length: number
  /** ritmo recente: olha as amostras dos últimos "span" ms */
  span: number
  /** ... que precisam cobrir pelo menos "cover" ms entre a primeira e a última */
  cover: number
  /** ... e a última precisa ter menos de "fresh" ms de idade */
  fresh: number
  /** reserva (ritmo da janela inteira): só depois de "minElapsed" ms desde o início da janela */
  minElapsed: number
}

const RULES: Record<string, Rule> = {
  '5h': { length: 5 * HOUR, span: HOUR, cover: 15 * MIN, fresh: 40 * MIN, minElapsed: 10 * MIN }, // fresh 40: o host consulta o uso a cada 30 min (usage-refresh.ps1) e a previsão não pode cair no ritmo da janela inteira no minuto antes da próxima
  semana: { length: 7 * 24 * HOUR, span: 24 * HOUR, cover: 3 * HOUR, fresh: 6 * HOUR, minElapsed: 6 * HOUR },
}

export const MAX_SAMPLES = 60 // por janela
const SAME_WINDOW_MS = 30 * MIN // voltas com menos que isso de diferença são a mesma janela (igual ao aviso de uso)
const DROP_PCT = 1 // queda maior que isso (em pontos) = a janela recomeçou (leituras de fontes diferentes variam alguns décimos)

/**
 * Previsão de uma janela. "samples" = amostras dessa janela, da mais velha para a mais nova.
 * Janela que não é 5 h nem semana, ou sem horário de volta = null (sem previsão).
 */
export function forecastWindow(w: ForecastWindow, samples: UsageSample[], now: number): UsageForecast | null {
  const rule = RULES[w.id]
  const { resetsAt } = w
  if (!rule || resetsAt === null) return null
  if (w.exact >= 100) return { state: 'exhausted', at: null, basis: 'window' }

  // Quanto tempo leva para gastar o que falta, no ritmo "dPct pontos em dt ms". Multiplica antes de dividir (sem inverter o ritmo) para o
  // caso de borda (gasta exatamente até a volta) dar sempre o mesmo resultado
  const finish = (dPct: number, dt: number, basis: UsageForecast['basis']): UsageForecast => {
    if (dPct <= 0) return { state: 'lasts', at: null, basis } // parado (ou caiu): dura até voltar
    const end = now + ((100 - w.exact) * dt) / dPct
    return end >= resetsAt ? { state: 'lasts', at: null, basis } : { state: 'runsOut', at: end, basis }
  }

  // Ritmo recente: amostras da última janela de observação, cobrindo tempo suficiente, com a última ainda fresca
  const recent = samples.filter((s) => s.at >= now - rule.span && s.at <= now)
  if (recent.length >= 2) {
    const first = recent[0]
    const last = recent[recent.length - 1]
    if (last.at - first.at >= rule.cover && now - last.at < rule.fresh) return finish(last.pct - first.pct, last.at - first.at, 'recent')
  }

  // Reserva: ritmo médio desde o início da janela (resetsAt - duração)
  const elapsed = now - (resetsAt - rule.length)
  if (elapsed < rule.minElapsed) return { state: 'measuring', at: null, basis: 'window' }
  return finish(w.exact, elapsed, 'window')
}

/** Amostras por "fonte|janela", da mais velha para a mais nova */
export type SampleStore = Map<string, UsageSample[]>

/** Guarda uma amostra. Repetida (mesma hora) ou mais velha que a última é ignorada; janela que recomeçou apaga as anteriores; no máximo 60 (ao passar, sai a do meio mais redundante) */
export function recordSample(store: SampleStore, s: UsageSample): UsageSample[] {
  const key = `${s.source}|${s.window}`
  let list = store.get(key)
  if (!list) store.set(key, (list = []))
  const last = list[list.length - 1]
  if (last) {
    if (s.at <= last.at) return list
    const sameWindow = last.resetsAt !== null && s.resetsAt !== null ? Math.abs(last.resetsAt - s.resetsAt) < SAME_WINDOW_MS : last.resetsAt === s.resetsAt
    if (!sameWindow || s.pct < last.pct - DROP_PCT) list.length = 0
  }
  list.push(s)
  // Passou do limite: descarta a do meio mais redundante (a de vizinhos mais próximos no tempo), nunca a primeira nem a última. Cobre mais tempo
  // do que descartar a mais velha
  while (list.length > MAX_SAMPLES) {
    let drop = 1
    let tightest = Infinity
    for (let i = 1; i < list.length - 1; i++) {
      const gap = list[i + 1].at - list[i - 1].at
      if (gap < tightest) {
        tightest = gap
        drop = i
      }
    }
    list.splice(drop, 1)
  }
  return list
}

/** Amostras de uma janela (vazio se não houver) */
export function samplesOf(store: SampleStore, source: string, window: string): UsageSample[] {
  return store.get(`${source}|${window}`) ?? []
}

/** Amostras do app (compartilhadas: o useUsage pode estar montado mais de uma vez) */
export const usageSamples: SampleStore = new Map()
