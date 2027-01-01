// Controles do note e números do sistema, como o host manda (só com a aba "Note" na tela)

export type AvellMode = 'Office' | 'Balance' | 'Turbo'
export type RadioKind = 'wifi' | 'bluetooth'
export type LaunchTarget = 'avell' | 'settings' | 'taskmgr' | 'snip' | 'lock' | 'wifi' | 'bluetooth' | 'dockerDesktop' | 'location' | 'airplane' | 'nightlight' | 'hotspot' | 'access' | 'account' | 'sleep' | 'hibernate' | 'restart' | 'shutdown' | 'signout' | 'devmgmt' | 'terminal'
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
  /** AppIDs do Iniciar que o Modo Jogo abre ao ligar, na ordem (ausente = o host mantém a lista salva) */
  openApps?: string[]
  /** atalho Ctrl+Alt+J ligado (ausente = o host mantém o salvo; a tela só manda se o host mandou `hotkey` no gameConfig) */
  hotkey?: boolean
  /** cartão "Vai jogar?" ligado (ausente = o host mantém o salvo; a tela só manda se o host mandou `askFaceit` no gameConfig) */
  askFaceit?: boolean
}

/** Atalho Ctrl+Alt+J como o host conta (gameConfig › hotkey). taken = outro programa já usa a combinação (o Windows recusou) */
export interface GameHotkey {
  on: boolean
  taken: boolean
}

// App do Iniciar na lista "Abrir ao ligar" (missing = sumiu do Iniciar: aparece, mas não abre)
export interface GameOpenApp {
  id: string
  name: string
  missing: boolean
}

export interface GameConfig extends Omit<GameSettings, 'openApps' | 'hotkey'> {
  apps: GameApp[]
  /** app da Avell instalado (senão some a opção "Avell em Turbo") */
  hasAvell?: boolean
  /** o que o Modo Jogo abre ao ligar (host sem a função: ausente) */
  openApps?: GameOpenApp[]
  /** AppIDs do Iniciar que são anti-cheat (a tela não oferece) */
  openBlocked?: string[]
  /** a tela "Abrir ao ligar" só existe com isto (Windows com o script do Modo Jogo) */
  canOpenApps?: boolean
  /** atalho Ctrl+Alt+J (game-key.ps1). Ausente = o host não tem o atalho (Linux, host antigo): a linha do ajuste some */
  hotkey?: GameHotkey
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null)
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const flag = (v: unknown): boolean => v === true
const AVELL_MODES: readonly string[] = ['Office', 'Balance', 'Turbo']
const POWER_MODES: readonly string[] = ['efficiency', 'balanced', 'performance', 'custom']

/**
 * Controles como a interface os usa: o PowerShell 5.1 escreve `{}` no lugar de `null` (ex.: `$(if (...) { $null })`), e um objeto no lugar de
 * texto derruba a tela inteira ("Objects are not valid as a React child"). Aqui tudo que não tem o tipo certo vira nulo.
 */
export function normalizeControls<T extends DeviceControls>(c: T): T {
  const none: Record<string, unknown> = {}
  const wifi: Record<string, unknown> = isObj(c.wifi) ? c.wifi : none
  const cable: Record<string, unknown> = isObj(c.cable) ? c.cable : none
  const bluetooth: Record<string, unknown> = isObj(c.bluetooth) ? c.bluetooth : none
  const gameMode: Record<string, unknown> = isObj(c.gameMode) ? c.gameMode : none
  const avell = isObj(c.avell) && 'busy' in c.avell ? c.avell : null
  const keyboard = isObj(c.keyboard) && Array.isArray(c.keyboard.layouts) ? c.keyboard : null
  return {
    ...c,
    brightness: count(c.brightness),
    volume: count(c.volume),
    muted: flag(c.muted),
    wifi: { available: flag(wifi.available), on: flag(wifi.on), name: text(wifi.name) },
    cable: { connected: flag(cable.connected), speed: count(cable.speed) },
    bluetooth: { available: flag(bluetooth.available), on: flag(bluetooth.on) },
    gameMode: { on: flag(gameMode.on), busy: flag(gameMode.busy) },
    avell: avell ? { mode: typeof avell.mode === 'string' && AVELL_MODES.includes(avell.mode) ? avell.mode : null, busy: flag(avell.busy) } : null,
    powerMode: typeof c.powerMode === 'string' && POWER_MODES.includes(c.powerMode) ? c.powerMode : null,
    keyboard: keyboard
      ? {
          current: text(keyboard.current),
          layouts: keyboard.layouts.filter(isObj).map((l) => ({ id: text(l.id) ?? '', label: text(l.label) ?? '', name: text(l.name) ?? '' })),
        }
      : null,
  }
}

/** Números do sistema com o mesmo cuidado: bateria e GPU só existem como objeto completo */
export function normalizeSystem<T extends SystemStats>(s: T): T {
  const battery = isObj(s.battery) && count(s.battery.pct) !== null ? { pct: count(s.battery.pct) as number, plugged: flag(s.battery.plugged), charging: flag(s.battery.charging) } : null
  const g = s.gpu
  const gpu =
    isObj(g) && count(g.use) !== null && count(g.temp) !== null && count(g.memUsed) !== null && count(g.memTotal) !== null
      ? { use: g.use, temp: g.temp, memUsed: g.memUsed, memTotal: g.memTotal }
      : null
  return { ...s, battery, gpu }
}

// Cor da barra pelo uso: verde, amarelo, vermelho
export function usageColor(pct: number) {
  return pct < 60 ? '#34D399' : pct < 85 ? '#FBBF24' : '#F87171'
}
