// Saúde da integração do Claude Code com o notch (hooks, status line, terminal do VS Code). O host monta (integration.ps1)

export type ClaudeSessionOrigin = 'panel' | 'vscodeTerminal' | 'terminal' | 'sdk' | 'other' | 'unknown'

export interface ClaudeHealthSession {
  id: string
  project: string
  origin: ClaudeSessionOrigin
  /** a status line rodou nesta sessão (existe agentes\<id>\sessao.json) */
  statusLine: boolean
  updatedAt: number
}

export interface ClaudeHealth {
  node: { found: boolean; path: string | null }
  hooks: {
    state: 'ok' | 'partial' | 'none' | 'wrongPath' | 'invalid' | 'unknown'
    missing: string[]
    wrongPath: string[]
    duplicated: string[]
  }
  statusLine: { state: 'ours' | 'chained' | 'other' | 'none' | 'error'; projectOverrides: string[] }
  /** claudeCode.useTerminal no settings do VS Code */
  vscodeTerminal: 'on' | 'off' | 'unknown' | 'noVscode'
  /** claude\*.json mais novo (ms) */
  lastHookAt: number | null
  /** agentes\*\sessao.json ou uso\claude.json mais novo (ms) */
  lastStatusLineAt: number | null
  sessions: ClaudeHealthSession[]
  checkedAt: number
}

export type ClaudeFixTarget = 'hooks' | 'statusLine' | 'all'

export interface ClaudeFixResult {
  target: ClaudeFixTarget
  ok: boolean
  output: string
}
