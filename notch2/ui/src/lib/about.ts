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
  /** true enquanto o atualizador roda (notch.ps1 -Acao Atualizar no clone, instalar.ps1 no pacote) */
  updating: boolean
  /** motivo da última atualização que falhou (últimos 30 min); null se não houve */
  updateError?: string | null
  /** vigia que reabre o notch se ele cair com a barra do Windows escondida */
  watchdog?: { enabled: boolean; running: boolean; relevant: boolean }
  /** estado do git para o botão de puxar: clean/upstream null = ainda conferindo */
  git?: { repo: boolean; clean: boolean | null; upstream: boolean | null }
  /** como o notch foi instalado; ausente = clone (host antigo) */
  install?: InstallInfo
  /** conferência de versão nova (só vale no pacote); ausente = nunca conferiu */
  update?: UpdateInfo
}

/** clone = repositório de desenvolvimento; package = instalado por instalar.ps1 / instalar-linux.sh (pasta com pacote.json na raiz) */
export interface InstallInfo {
  kind: 'clone' | 'package'
  /** pasta da instalação (a que tem `atual` e `versoes`); null no clone */
  dir: string | null
  /** tag da release instalada (v0.7.0); null no clone */
  tag: string | null
}

export interface UpdateInfo {
  state: 'idle' | 'checking' | 'available' | 'current' | 'error'
  /** versão mais nova achada (0.7.1), sem o v */
  latest: string | null
  /** quando conferiu pela última vez (ISO, UTC) */
  checkedAt: string | null
  error: string | null
}

export type MaintenanceAction = 'about' | 'update' | 'pullUpdate' | 'checkUpdate' | 'installUpdate' | 'restart' | 'openLog' | 'openData' | 'watchdogOn' | 'watchdogOff'
