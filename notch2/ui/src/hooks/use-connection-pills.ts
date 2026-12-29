import { useCan } from './use-capabilities'
import { useVpn } from './use-vpn'
import { quickPillIds } from '../lib/central'
import { arrangeGroup, type ArrangedItem, type ControlLayout } from '../lib/control-layout'

/**
 * As pílulas de "Conexões" que estão à mostra, na ordem (com os escondidos na edição). O ControlsCard usa para saber se sobra uma só (que sobe para a grade dos blocos)
 * e quantas fileiras o grupo tem; o QuickToggles desenha as mesmas. Sem a capacidade quickSettings (e no celular) é uma lista vazia
 */
export function useConnectionPills(layout: ControlLayout, editing: boolean, onOpenVpn?: () => void): ArrangedItem[] {
  const quick = useCan('quickSettings')
  const canTailscale = useCan('tailscale') // sem o tailscale.exe a chave não aparece
  const canVpn = useCan('vpn')
  const { info } = useVpn(canVpn && quick) // o host só lê as placas enquanto esta fileira (ou a tela de VPNs) está na tela
  const showVpn = canVpn && Boolean(onOpenVpn) && info.available && info.items.length > 0 // sem nenhuma VPN na máquina a pílula não aparece
  // O desenho salvo manda na ordem e no que fica escondido; o que a máquina não tem continua sumindo, também na edição
  return arrangeGroup('connections', quickPillIds({ quick, tailscale: canTailscale, vpn: showVpn }), layout, editing)
}
