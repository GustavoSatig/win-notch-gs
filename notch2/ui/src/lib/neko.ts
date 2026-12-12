import type { ClaudeSession } from './claude'
import { newestClaude, type UsageSource } from './usage'

// Neko, o mascote do notch: acessórios que mostram o que os agentes (sessões do Claude) estão fazendo
export const NEKO_NAME = 'Neko'

export interface NekoLook {
  /** óculos: alguma sessão trabalhando */
  glasses: boolean
  /** fone: sessão trabalhando e música tocando */
  headphones: boolean
  /** mouse na mão: sessão usando o computador ou o navegador (computer use) */
  mouse: boolean
  /** cópias esmaecidas atrás: sessões trabalhando além da primeira (máx. 3) */
  shadows: number
  /** sessões trabalhando agora */
  working: number
}

export const NO_LOOK: NekoLook = { glasses: false, headphones: false, mouse: false, shadows: 0, working: 0 }

const MAX_SHADOWS = 3
// Tipo de atividade gravado pelo hook quando a ferramenta é de computer use / navegador
export const COMPUTER_KIND = 'computador'

export function nekoLook(sessions: ClaudeSession[], musicPlaying: boolean): NekoLook {
  const working = sessions.filter((s) => s.state === 'working')
  return {
    glasses: working.length > 0,
    headphones: working.length > 0 && musicPlaying,
    mouse: working.some((s) => s.activity?.kind === COMPUTER_KIND),
    shadows: Math.min(MAX_SHADOWS, Math.max(0, working.length - 1)),
    working: working.length,
  }
}

// Uso do limite da conta, lido das fontes de uso (a status line do Claude Code grava uso/claude-<conta>.json)
export interface ClaudeUsage {
  /** maior % usado entre as janelas do Claude que ainda valem (5 h, semana, gasto) */
  percent: number
  /** janela do maior %: 'de 5 h', 'da semana' */
  window: string
}

const NEAR_LIMIT_PERCENT = 80 // a partir daqui o Neko fica cansado
const WINDOW_TEXT: Record<string, string> = { '5h': 'de 5 h', semana: 'da semana', gasto: 'de gasto' }

// Leitura do Claude que vale agora: fonte recente (leitura velha não deixa o Neko cansado à toa) e janela que ainda não recomeçou.
// Com mais de uma conta, vale a de leitura mais nova (a conta que está sendo usada agora)
export function claudeUsage(sources: UsageSource[]): ClaudeUsage | null {
  const source = newestClaude(sources, (s) => !s.stale)
  if (!source) return null
  let best: ClaudeUsage | null = null
  for (const w of source.windows) {
    if (!best || w.percent > best.percent) best = { percent: w.percent, window: WINDOW_TEXT[w.id] ?? `de ${w.label}` }
  }
  return best
}

export const isNearLimit = (usage: ClaudeUsage | null) => Boolean(usage && usage.percent >= NEAR_LIMIT_PERCENT)

// Texto do que o Neko está mostrando (dica do notch fechado); short = versão curta para o card do painel
export function describeLook(look: NekoLook, usage: ClaudeUsage | null, short = false): string {
  const parts: string[] = []
  if (look.working > 1) parts.push(short ? `${look.working} sessões` : `${look.working} sessões trabalhando`)
  if (look.mouse) parts.push(short ? 'computador' : 'usando o computador')
  if (look.headphones) parts.push(short ? 'música' : 'com música')
  if (usage && isNearLimit(usage)) parts.push(short ? `${usage.percent}% do limite` : `${usage.percent}% do limite ${usage.window}`)
  return parts.join(' · ')
}
