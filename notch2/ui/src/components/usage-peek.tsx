import type { UsageAlert } from '../lib/usage'

// Aviso de uso da IA na tela (modo 'usage' do notch, 520x54). Encaixe da Fase R: a Fase S desenha (molde: BatteryPeek)
export function UsagePeek({ alert, onClose }: { alert: UsageAlert; onClose: () => void }) {
  void alert
  void onClose
  return null
}
