// Tela "Segundo plano" da aba Note: o que abre com o Windows e o que está rodando (o host lê só com a tela aberta)

/** De onde o item abre: os três primeiros mudam sem admin */
export type StartupSource = 'run' | 'folder' | 'store' | 'machineRun' | 'machineRun32' | 'machineFolder' | 'service'

export interface StartupItem {
  id: string
  name: string
  source: StartupSource
  enabled: boolean
  /** dá para ligar/desligar sem admin */
  editable: boolean
  /** o próprio notch: nunca desliga por aqui */
  locked: boolean
  /** nome no registro, quando é diferente do nome do app */
  detail: string | null
  /** chave do ícone (pedido ao host com appIcons) */
  icon: string | null
}

export interface RunningApp {
  /** caminho do .exe (grupo) */
  key: string
  name: string
  ramMb: number
  /** % do processador inteiro */
  cpu: number
  /** processos do grupo */
  count: number
  /** tem janela aberta */
  window: boolean
  /** nunca encerra por aqui (lista do Modo Jogo, notch, Explorer, anti-cheats) */
  protected: boolean
  /** pediu para fechar a janela; força se não fechar */
  closing: boolean
  icon: string | null
}

export type RunningSort = 'ram' | 'cpu'

export const SOURCE_LABEL: Record<StartupSource, string> = {
  run: 'Registro do usuário',
  folder: 'Pasta Inicializar',
  store: 'App da Store',
  machineRun: 'Registro da máquina',
  machineRun32: 'Registro da máquina (32 bits)',
  machineFolder: 'Inicializar de todos',
  service: 'Serviço',
}

const SOURCE_ORDER: StartupSource[] = ['run', 'folder', 'store', 'machineRun', 'machineRun32', 'machineFolder', 'service']

// Sem admin primeiro (ligados antes), depois o que precisa de admin (serviços por último)
export function splitStartup(items: StartupItem[]) {
  const byName = (a: StartupItem, b: StartupItem) => a.name.localeCompare(b.name, 'pt-BR')
  const user = items.filter((i) => i.editable || i.locked).sort((a, b) => Number(b.enabled) - Number(a.enabled) || byName(a, b))
  const admin = items
    .filter((i) => !i.editable && !i.locked)
    .sort((a, b) => SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source) || Number(b.enabled) - Number(a.enabled) || byName(a, b))
  return { user, admin }
}

export function sortRunning(apps: RunningApp[], by: RunningSort) {
  return [...apps].sort((a, b) => (by === 'cpu' ? b.cpu - a.cpu || b.ramMb - a.ramMb : b.ramMb - a.ramMb || b.cpu - a.cpu))
}

// "350 MB", "1,3 GB"
export function formatRam(mb: number) {
  return mb >= 1024 ? `${(mb / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB` : `${Math.round(mb)} MB`
}

// "0%", "2,1%", "35%"
export function formatCpu(pct: number) {
  return `${pct.toLocaleString('pt-BR', { maximumFractionDigits: pct >= 10 ? 0 : 1 })}%`
}
