import { runningCount, type SessionAgents } from './agents'
import type { CalendarEvent } from './ical'

// Textos e contas do cartão "Hoje" da aba Agora (funções puras: o cartão só mostra)

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const pad = (n: number) => String(n).padStart(2, '0')

/** Hora e minuto como "14:05" (fixo, sem depender do idioma do sistema) */
export const clockText = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`

/** Data curta do cabeçalho do cartão: "Ter, 16 dez" */
export function todayHeader(now: Date): string {
  return `${WEEKDAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()]}`
}

export interface TodayEvent {
  /** live = acontecendo agora, next = ainda hoje, none = nada mais hoje, off = módulo Agenda desligado */
  tone: 'live' | 'next' | 'none' | 'off'
  /** "agora" ou "14:00"; vazio em none e off */
  time: string
  title: string
}

/** Linha do próximo evento do dia (o `next` vem de `nextToday`: já ignora o que acabou e o dia inteiro) */
export function todayEvent(next: CalendarEvent | null, now: Date, agendaOn: boolean): TodayEvent {
  if (!agendaOn) return { tone: 'off', time: '', title: 'Agenda desligada · ligar em Módulos' }
  if (!next) return { tone: 'none', time: '', title: 'Nada mais na agenda hoje' }
  if (next.start <= now) return { tone: 'live', time: 'agora', title: next.title }
  return { tone: 'next', time: clockText(next.start), title: next.title }
}

/** Subagentes de todas as sessões: total e quantos rodam agora; null quando não há nenhum */
export function agentsSummary(groups: SessionAgents[]): { total: number; running: number } | null {
  let total = 0
  let running = 0
  for (const g of groups) {
    total += g.agents.length
    running += runningCount(g)
  }
  return total > 0 ? { total, running } : null
}
