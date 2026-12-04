// Dados da página Ajustes › Sobre (o host manda em resposta a maintenance/about)
export interface AboutInfo {
  version: string
  webview: string
  commit: string | null
  /** quando a interface foi buildada (ISO) */
  builtAt: string | null
  root: string
  dataDir: string
  updating: boolean
}

export type MaintenanceAction = 'about' | 'update' | 'pullUpdate' | 'restart' | 'openLog' | 'openData'
