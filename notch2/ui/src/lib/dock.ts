// Dock: o notch fechado como barra de tarefas. Tipos das mensagens do host (dock.ps1) e das ações da interface

/** Uma janela aberta de um app do dock (mais recente primeiro dentro do app) */
export interface DockWindow {
  id: string
  title: string
  minimized: boolean
  /** pedindo atenção (piscando na barra) */
  flashing: boolean
}

/** Um app do dock: fixado, aberto ou os dois; as janelas do mesmo app ficam agrupadas */
export interface DockApp {
  /** 'aumid:<AUMID>' ou 'exe:<caminho do .exe em minúsculas>' */
  key: string
  name: string
  /** chave 'app:<parsing>' (o mesmo esquema do Send-AppIcons); o ícone chega por 'image' e fica em lib/app-icons */
  icon: string | null
  pinned: boolean
  /** id do app fixado em apps.json (para desafixar); null se não está fixado */
  pinId: string | null
  /** dá para abrir outra instância (o app tem entrada no Menu Iniciar) */
  launchable: boolean
  windows: DockWindow[]
}

/** Estado do sistema nos ícones de status do dock */
export interface DockStatus {
  net: 'wifi' | 'cable' | 'none'
  /** 0 a 100; null = sem leitura */
  volume: number | null
  muted: boolean
  /** 0 a 100; null = sem bateria */
  battery: number | null
  charging: boolean
}

export type DockWindowAction = 'focus' | 'minimize' | 'close'
