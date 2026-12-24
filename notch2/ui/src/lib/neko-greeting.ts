// Aceno do Neko, uma vez por dia (Mão rápida): quando ele aparece pela primeira vez no dia, dá um tchauzinho com a patinha.
// Puro e sem DOM: o relógio e o armazenamento vêm de fora. Quem escuta o notch (abrir, janela à vista, mouse) é hooks/use-neko-gesture.ts.

/** Chave do localStorage com o dia do último aceno (AAAA-MM-DD, já com a virada às 5 h) */
export const GREETING_KEY = 'notch.neko.greeting'

/** O dia vira às 5 h da manhã: quem fica acordado até as 3 h ainda está no mesmo dia */
export const GREETING_DAY_START_HOUR = 5

const pad = (n: number) => String(n).padStart(2, '0')

/** Dia do aceno (AAAA-MM-DD, hora local) de um horário: antes das 5 h ainda é o dia anterior */
export function greetingDay(now: number): string {
  const d = new Date(now - GREETING_DAY_START_HOUR * 3_600_000)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Falta acenar hoje? Sem dia salvo, ou um valor que não é o dia de hoje (inclusive lixo no disco), é devido */
export function greetingDue(savedDay: string | null | undefined, now: number): boolean {
  return savedDay !== greetingDay(now)
}

/** Próxima virada do dia (as 5 h seguintes, hora local) depois de `now`: dali em diante o aceno volta a ser devido */
export function nextGreetingAt(now: number): number {
  const d = new Date(now)
  d.setHours(GREETING_DAY_START_HOUR, 0, 0, 0)
  if (d.getTime() <= now) d.setDate(d.getDate() + 1)
  return d.getTime()
}

export interface GreetingStore {
  get(): string | null
  set(day: string): void
}

export interface Greeting {
  /** Já é hora de acenar (o dia virou desde o último aceno)? Só lê o disco na primeira vez: depois compara com um horário na memória */
  pending(now: number): boolean
  /** Reserva o aceno de hoje: relê o disco (a outra janela pode ter acenado) e grava o dia. true = este Neko acena */
  claim(now: number): boolean
}

/** Controle do aceno do dia; o armazenamento que falha (sem localStorage) cai para a memória da página */
export function createGreeting(store: GreetingStore): Greeting {
  let nextAt: number | null = null
  let memoryDay: string | null = null

  const read = (): string | null => {
    try { return store.get() ?? memoryDay } catch { return memoryDay }
  }

  return {
    pending(now) {
      if (nextAt === null) nextAt = greetingDue(read(), now) ? 0 : nextGreetingAt(now)
      return now >= nextAt
    },
    claim(now) {
      const due = greetingDue(read(), now)
      nextAt = nextGreetingAt(now)
      if (!due) return false
      memoryDay = greetingDay(now)
      try { store.set(memoryDay) } catch { /* sem armazenamento: vale só nesta página */ }
      return true
    },
  }
}

export type ArrivalChoice = 'wave' | 'stretch' | 'settle' | null

export interface ArrivalState {
  now: number
  /** o aceno de hoje ainda não foi dado (Greeting.pending) */
  wavePending: boolean
  /** o aceno só toca a partir daqui (espera da abertura) e só espera hora livre até aqui */
  waveFrom: number
  waveUntil: number
  /** o Neko está com a patinha ocupada (computer use): não acena */
  hand: boolean
  /** "Também de vez em quando" ligado: só então o espreguiçar vale */
  stretchOn: boolean
  /** até quando um espreguiçar devido espera uma hora livre (0 = nenhum devido) */
  stretchUntil: number
}

/**
 * O que o Neko faz ao chegar: o aceno do dia ganha do espreguiçar (e o cancela). 'settle' = o aceno é devido mas a espera da
 * abertura ainda não acabou (tentar de novo em waveFrom); null = nada devido
 */
export function arrivalChoice(s: ArrivalState): ArrivalChoice {
  const wave = s.wavePending && s.now < s.waveUntil && !s.hand
  if (wave) return s.now < s.waveFrom ? 'settle' : 'wave'
  return s.stretchOn && s.now < s.stretchUntil ? 'stretch' : null
}
