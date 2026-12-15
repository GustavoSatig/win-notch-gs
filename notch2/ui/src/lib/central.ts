// Central de controle (aba Note, id `device`): regras puras da tela, sem React

/** As pílulas da fileira "Conexões", na ordem em que aparecem */
export type QuickPillId = 'hotspot' | 'tailscale' | 'vpn'

export interface QuickPillCaps {
  /** capacidade `quickSettings` (Windows): sem ela a fileira inteira some */
  quick: boolean
  /** capacidade `tailscale` (o tailscale.exe existe) */
  tailscale: boolean
  /** a pílula VPN pode aparecer: capacidade `vpn`, leitura disponível e ao menos uma VPN na máquina */
  vpn: boolean
}

/** Pílulas de "Conexões": Hotspot, Tailscale e VPN, nessa ordem, cada uma só com o que a máquina tem. Sem `quickSettings` nenhuma */
export function quickPillIds({ quick, tailscale, vpn }: QuickPillCaps): QuickPillId[] {
  if (!quick) return []
  const ids: QuickPillId[] = ['hotspot']
  if (tailscale) ids.push('tailscale')
  if (vpn) ids.push('vpn')
  return ids
}

/** O foco está num campo em que se digita? (Esc é do campo, não da tela) */
export function isEditableTarget(element: { tagName: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!element) return false
  if (element.isContentEditable) return true
  const tag = element.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select'
}
