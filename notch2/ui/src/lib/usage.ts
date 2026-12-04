import type { UsageLevel } from './settings'

// Uso da IA (% das janelas de 5 h e da semana). Encaixe da Fase R: a Fase S preenche o parser e as cores.

// Arquivo gravado em %LOCALAPPDATA%\gustavo-notch\uso\<fonte>.json (uma fonte por arquivo)
export interface RawUsageWindow {
  id: string
  rotulo: string
  /** % usado (0 a 100) */
  uso: number
  /** quando a janela recomeça (ISO) */
  volta?: string | null
}

export interface RawUsageFile {
  versao: number
  fonte: string
  nome: string
  atualizado: string
  janelas: RawUsageWindow[]
}

export interface UsageWindow {
  id: string
  label: string
  /** % usado, inteiro */
  percent: number
  /** quando a janela recomeça (ms); null = sem horário */
  resetsAt: number | null
}

export interface UsageSource {
  id: string
  name: string
  /** última leitura (ms) */
  updatedAt: number
  /** leitura velha (mais de 2 h) */
  stale: boolean
  windows: UsageWindow[]
}

/** Como está a status line do Claude Code (lida do ~/.claude/settings.json pelo host) */
export interface StatusLineState {
  state: 'ours' | 'chained' | 'other' | 'none' | 'error'
  detail?: string
}

/** Aviso de uso na tela (fase S: nível atingido por uma janela de uma fonte) */
export interface UsageAlert {
  key: string
  sourceName: string
  windowLabel: string
  percent: number
  level: UsageLevel
  resetsAt: number | null
}

// Fase S: valida os arquivos, tira janelas vencidas e fontes sem janela
export function parseUsageSources(raw: RawUsageFile[], now: number): UsageSource[] {
  void raw
  void now
  return []
}
