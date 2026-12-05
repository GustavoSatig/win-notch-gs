// Dados da página Ajustes › Sobre (o host manda em resposta a maintenance/about)
export interface AboutInfo {
  version: string
  webview: string
  /** hash completo do commit (lido de .git, sem rodar o git) */
  commit: string | null
  branch?: string | null
  /** quando a interface foi buildada (ISO) */
  builtAt: string | null
  root: string
  dataDir: string
  /** true enquanto o notch.ps1 -Acao Atualizar roda */
  updating: boolean
  /** motivo da última atualização que falhou (últimos 30 min); null se não houve */
  updateError?: string | null
  /** vigia que reabre o notch se ele cair com a barra do Windows escondida */
  watchdog?: { enabled: boolean; running: boolean; relevant: boolean }
  /** estado do git para o botão de puxar: clean/upstream null = ainda conferindo */
  git?: { repo: boolean; clean: boolean | null; upstream: boolean | null }
}

export type MaintenanceAction = 'about' | 'update' | 'pullUpdate' | 'restart' | 'openLog' | 'openData' | 'watchdogOn' | 'watchdogOff'
