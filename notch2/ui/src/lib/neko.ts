import type { ClaudeSession } from './claude'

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

// Uso do limite da conta (claude-uso.json, gravado pela status line notch\claude\statusline.js)
export interface RawUsage {
  atualizado?: string
  cincoHoras?: { uso: number; volta?: string | null } | null
  seteDias?: { uso: number; volta?: string | null } | null
}

export interface ClaudeUsage {
  /** maior % usado entre as janelas que ainda valem (5 h e 7 dias) */
  percent: number
  /** janela do maior %: '5 h' ou '7 dias' */
  window: string
}

const NEAR_LIMIT_PERCENT = 80 // a partir daqui o Neko fica cansado
const USAGE_MAX_AGE_MS = 5 * 60 * 60_000 // leitura sem atualização há 5 h não vale mais

export function parseUsage(raw: RawUsage | null | undefined, now = Date.now()): ClaudeUsage | null {
  if (!raw) return null
  const updated = raw.atualizado ? Date.parse(raw.atualizado) : NaN
  if (!Number.isFinite(updated) || now - updated > USAGE_MAX_AGE_MS) return null
  const windows: [string, RawUsage['cincoHoras']][] = [
    ['5 h', raw.cincoHoras],
    ['7 dias', raw.seteDias],
  ]
  let best: ClaudeUsage | null = null
  for (const [name, w] of windows) {
    if (!w || typeof w.uso !== 'number') continue
    const reset = w.volta ? Date.parse(w.volta) : NaN
    if (Number.isFinite(reset) && reset <= now) continue // janela já recomeçou
    if (!best || w.uso > best.percent) best = { percent: Math.round(w.uso), window: name }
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
  if (usage && isNearLimit(usage)) parts.push(short ? `${usage.percent}% do limite` : `${usage.percent}% do limite de ${usage.window}`)
  return parts.join(' · ')
}
