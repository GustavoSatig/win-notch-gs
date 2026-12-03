import { dayKey } from './ical'

// Feriados nacionais do Brasil (e os pontos facultativos mais comuns) de um ano: chave do dia -> nome
const FIXED: [month: number, day: number, name: string][] = [
  [1, 1, 'Ano Novo'],
  [4, 21, 'Tiradentes'],
  [5, 1, 'Dia do Trabalho'],
  [9, 7, 'Independência'],
  [10, 12, 'Nossa Senhora Aparecida'],
  [11, 2, 'Finados'],
  [11, 15, 'Proclamação da República'],
  [11, 20, 'Consciência Negra'],
  [12, 25, 'Natal'],
]

// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher)
function easter(year: number) {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

const cache = new Map<number, Map<string, string>>()

export function holidays(year: number) {
  let map = cache.get(year)
  if (map) return map
  map = new Map()
  for (const [mo, d, name] of FIXED) map.set(dayKey(new Date(year, mo - 1, d)), name)
  const e = easter(year)
  const fromEaster = (days: number) => dayKey(new Date(year, e.getMonth(), e.getDate() + days))
  map.set(fromEaster(-48), 'Carnaval')
  map.set(fromEaster(-47), 'Carnaval')
  map.set(fromEaster(-2), 'Sexta-feira Santa')
  map.set(fromEaster(60), 'Corpus Christi')
  cache.set(year, map)
  return map
}

export const holidayOf = (d: Date) => holidays(d.getFullYear()).get(dayKey(d))
