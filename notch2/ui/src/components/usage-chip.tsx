import type { UsageSource } from '../lib/usage'

interface UsageChipProps {
  sources: UsageSource[]
  /** pill: no notch fechado; header: no cabeçalho do painel aberto */
  variant: 'pill' | 'header'
  onClick?: () => void
}

// Chip com o uso da IA (barrinhas por janela e o % da pior). Encaixe da Fase R: a Fase S desenha
export function UsageChip({ sources, variant, onClick }: UsageChipProps) {
  void sources
  void variant
  void onClick
  return null
}
