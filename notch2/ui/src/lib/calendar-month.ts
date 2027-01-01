// Contas do mês da Agenda: a grade de 6 semanas e quais eventos encostam em cada dia (puro; testes em tools/testes/calendario-mes.test.mjs)
import type { AgendaEvent } from './agenda'

export const DAY_MS = 86_400_000
/** 6 semanas de 7 dias */
export const GRID_DAYS = 42

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Primeiro quadro da grade: o domingo no dia 1 do mês ou antes dele */
export const gridStartOf = (month: Date) => {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  return addDays(first, -first.getDay())
}

/** Os dias da grade do mês, começando no domingo */
export const monthGrid = (month: Date) => {
  const start = gridStartOf(month)
  return Array.from({ length: GRID_DAYS }, (_, i) => addDays(start, i))
}

// Evento encosta no dia (os de dia inteiro terminam à meia-noite do dia seguinte)
export const touchesDay = (e: Pick<AgendaEvent, 'start' | 'end'>, day: Date) => {
  const a = day.getTime()
  const b = a + DAY_MS
  const s = e.start.getTime()
  const end = e.end.getTime()
  return s < b && (end > a || (end === s && s >= a))
}
