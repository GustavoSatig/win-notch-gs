// Controles do note e números do sistema, como o host manda (só com a aba "Note" na tela)

export type AvellMode = 'Office' | 'Balance' | 'Turbo'
export type RadioKind = 'wifi' | 'bluetooth'
export type LaunchTarget = 'avell' | 'settings' | 'taskmgr' | 'snip' | 'lock' | 'wifi' | 'bluetooth' | 'dockerDesktop' | 'location' | 'airplane' | 'nightlight' | 'hotspot' | 'access' | 'sleep' | 'restart' | 'shutdown' | 'signout' | 'devmgmt' | 'terminal'
/** Modo de energia do Windows (Configurações > Energia); 'custom' = plano que não é nenhum dos três */
export type PowerMode = 'efficiency' | 'balanced' | 'performance'

export interface DeviceControls {
  /** 0–100; null quando a tela não aceita (ex.: monitor externo) */
  brightness: number | null
  /** 0–100; null sem saída de áudio */
  volume: number | null
  muted: boolean
  wifi: { available: boolean; on: boolean; name: string | null }
  /** cabo de rede: conectado e velocidade do link (Mb/s) */
  cable: { connected: boolean; speed: number | null }
  bluetooth: { available: boolean; on: boolean }
  gameMode: { on: boolean; busy: boolean }
  /** null = máquina sem o app da Avell (aí aparece o modo de energia do Windows) */
  avell: { mode: AvellMode | null; busy: boolean } | null
  powerMode: PowerMode | 'custom' | null
  /** layouts do teclado instalados e o da janela em primeiro plano (id em hexadecimal) */
  keyboard: KeyboardState | null
}

export interface KeyboardState {
  current: string | null
  layouts: { id: string; label: string; name: string }[]
}

export interface SystemStats {
  cpu: number
  /** GB */
  ramUsed: number
  ramTotal: number
  /** NVIDIA (nvidia-smi); memória em MB, temperatura em °C */
  gpu: { use: number; temp: number; memUsed: number; memTotal: number } | null
  /** false = máquina sem nvidia-smi: some com as linhas de GPU/VRAM */
  hasGpu?: boolean
  battery: { pct: number; plugged: boolean; charging: boolean } | null
}

// App que dá para marcar no Modo Jogo: com janela (fecha educadamente) ou de segundo plano (encerra)
export interface GameApp {
  process: string
  name: string
  kind: 'window' | 'background'
  running: boolean
  icon: string | null
}

// O que o Modo Jogo faz (config.json no LOCALAPPDATA, seção modoJogo)
export interface GameSettings {
  closeApps: string[]
  killApps: string[]
  stopWsl: boolean
  avellTurbo: boolean
  /** não mede FPS com o FACEIT AC ou o Gamers Club AC aberto */
  anticheatPause: boolean
}

export interface GameConfig extends GameSettings {
  apps: GameApp[]
  /** app da Avell instalado (senão some a opção "Avell em Turbo") */
  hasAvell?: boolean
}

// Cor da barra pelo uso: verde, amarelo, vermelho
export function usageColor(pct: number) {
  return pct < 60 ? '#34D399' : pct < 85 ? '#FBBF24' : '#F87171'
}
