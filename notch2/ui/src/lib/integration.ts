// Saúde da integração do Claude Code com o notch (hooks, status line, terminal do VS Code). O host monta (integration.ps1)

export type ClaudeSessionOrigin = 'panel' | 'vscodeTerminal' | 'terminal' | 'sdk' | 'desktop' | 'other' | 'unknown'

export interface ClaudeHealthSession {
  id: string
  project: string
  /** de onde a sessão veio (palpite pela variável CLAUDE_CODE_ENTRYPOINT, que não é documentada) */
  origin: ClaudeSessionOrigin
  /** a status line rodou nesta sessão (existe agentes\<id>\sessao.json) */
  statusLine: boolean
  updatedAt: number
}

export interface ClaudeHealth {
  node: { found: boolean; path: string | null }
  hooks: {
    state: 'ok' | 'partial' | 'none' | 'wrongPath' | 'invalid' | 'unknown'
    /** eventos sem o hook do notch */
    missing: string[]
    /** eventos com o hook de outra pasta */
    wrongPath: string[]
    /** eventos com mais de um hook do notch */
    duplicated: string[]
    /** eventos com opções diferentes das atuais (async, timeout, matcher) */
    outdated: string[]
  }
  statusLine: {
    state: 'ours' | 'chained' | 'other' | 'none' | 'error'
    /** a status line do notch aponta para o statusline.js desta pasta */
    pathOk: boolean
    /** arquivos de projeto com status line própria (valem mais que a do usuário) */
    projectOverrides: string[]
  }
  /** claudeCode.useTerminal no settings do VS Code ('unknown' = não deu para ler, ex.: tem comentários) */
  vscodeTerminal: 'on' | 'off' | 'unknown' | 'noVscode'
  /** claude\*.json mais novo (ms) */
  lastHookAt: number | null
  /** agentes\*\sessao.json ou uso\claude.json mais novo (ms) */
  lastStatusLineAt: number | null
  sessions: ClaudeHealthSession[]
  checkedAt: number
}

/** O que o "Corrigir" mexe (também é o que a interface manda em claudeFix) */
export type ClaudeFixTarget = 'hooks' | 'statusLine' | 'all'

/** claudeFixResult também responde às ações do terminal do VS Code */
export interface ClaudeFixResult {
  target: ClaudeFixTarget | 'vscodeCopy' | 'vscodeEnable'
  ok: boolean
  output: string
}

export const ORIGIN_LABEL: Record<ClaudeSessionOrigin, string> = {
  panel: 'painel do VS Code',
  vscodeTerminal: 'terminal do VS Code',
  terminal: 'terminal',
  sdk: 'SDK',
  desktop: 'Claude Desktop',
  other: 'outro',
  unknown: 'origem desconhecida',
}

/** Sessão que roda no terminal (a status line só roda aí) */
export const isTerminalOrigin = (origin: ClaudeSessionOrigin) => origin === 'terminal' || origin === 'vscodeTerminal'

// "agora", "há 2 min", "há 3 h", "há 2 dias"
export function formatAgoShort(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `há ${hours} h`
  return `há ${Math.floor(hours / 24)} dias`
}

export type Tone = 'good' | 'warn' | 'bad' | 'idle'

export const TONE_COLOR: Record<Tone, string> = { good: '#34D399', warn: '#FBBF24', bad: '#F87171', idle: '#A1A1AA' }

export interface Row {
  tone: Tone
  /** valor curto, ao lado do rótulo */
  text: string
  /** texto completo (dica ao passar o mouse) */
  detail?: string
}

const TOTAL_EVENTS = 12 // eventos que o instalador de hooks cuida

// Linha "Hooks": quantos dos eventos estão certos
export function describeHooks(health: ClaudeHealth): Row {
  const { hooks } = health
  switch (hooks.state) {
    case 'ok':
      return { tone: 'good', text: `${TOTAL_EVENTS} de ${TOTAL_EVENTS}` }
    case 'none':
      return { tone: 'bad', text: 'não instalados', detail: 'Nenhum hook do notch está no settings.json do Claude Code.' }
    case 'invalid':
      return { tone: 'bad', text: 'settings.json inválido', detail: 'O settings.json do Claude Code não é um JSON válido: o notch não mexe nele.' }
    case 'wrongPath':
    case 'partial': {
      const detail = [
        hooks.missing.length ? `Faltam: ${hooks.missing.join(', ')}` : '',
        hooks.wrongPath.length ? `Em outra pasta: ${hooks.wrongPath.join(', ')}` : '',
        hooks.outdated.length ? `Opções antigas: ${hooks.outdated.join(', ')}` : '',
        hooks.duplicated.length ? `Duplicados: ${hooks.duplicated.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n')
      if (hooks.missing.length > 0) {
        const [first] = hooks.missing
        return { tone: 'warn', text: `faltam ${hooks.missing.length}: ${first}${hooks.missing.length > 1 ? '…' : ''}`, detail }
      }
      if (hooks.wrongPath.length > 0) return { tone: 'warn', text: 'apontam para outra pasta', detail }
      return { tone: 'warn', text: 'precisam de ajuste', detail }
    }
    default:
      return { tone: 'idle', text: 'não deu para conferir' }
  }
}

// Linha "Status line"
export function describeStatusLine(health: ClaudeHealth): Row {
  const { statusLine } = health
  switch (statusLine.state) {
    case 'ours':
    case 'chained':
      if (!statusLine.pathOk) return { tone: 'warn', text: 'aponta para outra pasta', detail: 'A status line do notch aponta para outra pasta.' }
      return { tone: 'good', text: statusLine.state === 'chained' ? 'instalada, com a sua' : 'instalada' }
    case 'other':
      return { tone: 'warn', text: 'é a sua própria', detail: 'Você usa outra status line. Em Claude › Uso da IA dá para instalar a do notch junto com ela.' }
    case 'none':
      return { tone: 'idle', text: 'não instalada', detail: 'Sem ela o notch não lê o % do limite.' }
    default:
      return { tone: 'bad', text: 'não deu para conferir' }
  }
}

/** O que o "Corrigir" faz agora (null = nada a corrigir, ou não dá: sem Node, settings.json inválido) */
export function fixTarget(health: ClaudeHealth): ClaudeFixTarget | null {
  if (!health.node.found) return null
  const hooksBad = health.hooks.state === 'none' || health.hooks.state === 'partial' || health.hooks.state === 'wrongPath'
  const { state, pathOk } = health.statusLine
  const statusBad = state === 'none' || ((state === 'ours' || state === 'chained') && !pathOk)
  if (hooksBad && statusBad) return 'all'
  if (hooksBad) return 'hooks'
  if (statusBad) return 'statusLine'
  return null
}

export type UsageDiagnosis =
  | { kind: 'checking' }
  | { kind: 'notInstalled' }
  | { kind: 'error'; detail: string }
  | { kind: 'panelOnly' }
  | { kind: 'projectOverride'; files: string[] }
  | { kind: 'terminalNoReading' }
  | { kind: 'idle' }

// Por que não há leitura de uso: o primeiro caso que bater (status line fora, só painel, status line de projeto, terminal sem leitura)
export function diagnoseUsage(health: ClaudeHealth | null): UsageDiagnosis {
  if (!health) return { kind: 'checking' }
  const { statusLine, sessions } = health
  if (statusLine.state === 'none') return { kind: 'notInstalled' }
  if (statusLine.state === 'error') return { kind: 'error', detail: health.node.found ? 'Não deu para ler o settings.json do Claude Code.' : 'Node.js não encontrado.' }
  if (sessions.length > 0 && sessions.every((s) => s.origin === 'panel')) return { kind: 'panelOnly' }
  if (statusLine.projectOverrides.length > 0) return { kind: 'projectOverride', files: statusLine.projectOverrides }
  if (sessions.some((s) => isTerminalOrigin(s.origin))) return { kind: 'terminalNoReading' }
  return { kind: 'idle' }
}
