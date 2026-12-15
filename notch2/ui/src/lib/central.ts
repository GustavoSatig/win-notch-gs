// Central de controle (aba Note, id `device`): regras puras da tela, sem React

/** As pílulas da fileira "Conexões", na ordem em que aparecem (3 colunas: Avião, Hotspot, Projetar / Tailscale, VPN) */
export type QuickPillId = 'airplane' | 'hotspot' | 'display' | 'tailscale' | 'vpn'

export interface QuickPillCaps {
  /** capacidade `quickSettings` (Windows): sem ela a fileira inteira some */
  quick: boolean
  /** capacidade `tailscale` (o tailscale.exe existe) */
  tailscale: boolean
  /** a pílula VPN pode aparecer: capacidade `vpn`, leitura disponível e ao menos uma VPN na máquina */
  vpn: boolean
}

/** Pílulas de "Conexões": Modo avião, Hotspot, Projetar, Tailscale e VPN, nessa ordem; Tailscale e VPN só com o que a máquina tem. Sem `quickSettings` nenhuma */
export function quickPillIds({ quick, tailscale, vpn }: QuickPillCaps): QuickPillId[] {
  if (!quick) return []
  const ids: QuickPillId[] = ['airplane', 'hotspot', 'display']
  if (tailscale) ids.push('tailscale')
  if (vpn) ids.push('vpn')
  return ids
}

/** As ferramentas do cartão Sistema: cada uma é um botão com nome (ícone em cima, rótulo embaixo) */
export type ToolId = 'background' | 'docker' | 'printer' | 'phone' | 'keyboard' | 'settings' | 'taskmgr' | 'snip' | 'lock' | 'avell'

export interface ToolCaps {
  /** o painel está no celular (aba Controle do app): o host só aceita Bloquear, e Docker e Impressora abrem telas que o celular tem */
  remote: boolean
  /** o host achou o app da Avell nesta máquina */
  hasAvell: boolean
  /** capacidade `avell` (o app da Avell pode ser aberto) */
  canAvell: boolean
  /** capacidade `background` (tela Segundo plano) */
  canBackground: boolean
  /** docker.exe instalado e módulo ligado */
  docker: boolean
  /** módulo Impressora 3D ligado */
  printer: boolean
  /** celular ligado e ao menos um aparelho pareado */
  phone: boolean
  /** o teclado tem mais de um layout para mostrar (US / ABNT) */
  keyboard: boolean
}

/** As duas linhas de ferramentas (até 5 células cada): `notch` abre telas do próprio notch; `windows` abre algo no sistema (↗ ou bloqueio), na ordem Config., Gerenciador, Captura, Bloquear e Avell */
export function toolRows({ remote, hasAvell, canAvell, canBackground, docker, printer, phone, keyboard }: ToolCaps): { notch: ToolId[]; windows: ToolId[] } {
  // Celular: nada de janelas na tela do PC, nem as telas que só existem no PC (Segundo plano, Celular) nem troca de teclado
  if (remote) {
    const notch: ToolId[] = []
    if (docker) notch.push('docker')
    if (printer) notch.push('printer')
    return { notch, windows: ['lock'] }
  }
  const notch: ToolId[] = []
  if (canBackground) notch.push('background')
  if (docker) notch.push('docker')
  if (printer) notch.push('printer')
  if (phone) notch.push('phone')
  if (keyboard) notch.push('keyboard')
  const windows: ToolId[] = ['settings', 'taskmgr', 'snip', 'lock']
  if (hasAvell && canAvell) windows.push('avell')
  return { notch, windows }
}

/** O foco está num campo em que se digita? (Esc é do campo, não da tela) */
export function isEditableTarget(element: { tagName: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!element) return false
  if (element.isContentEditable) return true
  const tag = element.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select'
}
