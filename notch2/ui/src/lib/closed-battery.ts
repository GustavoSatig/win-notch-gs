// Notch fechado: chip da bateria fora da tomada (o host manda `miniPower` a cada 30 s; só máquina com bateria)
import type { MiniPower } from './settings'

/** Com esta carga (ou menos) o chip fica vermelho; é o mesmo corte do ícone de bateria do dock */
export const LOW_BATTERY_PCT = 20

/** O que o chip mostra */
export interface BatteryChip {
  pct: number
  /** 20% ou menos: vermelho */
  low: boolean
  /** ícone: cheia, no meio ou fraca */
  level: 'full' | 'medium' | 'low'
  text: string
  title: string
}

/**
 * Chip da bateria: só fora da tomada. Na tomada (carregando ou cheia), sem leitura ou com número fora de 0 a 100 (o host
 * não manda 255 = sem bateria, mas a interface não confia) não há chip.
 */
export function batteryChip(power: MiniPower | null | undefined): BatteryChip | null {
  if (!power || power.plugged) return null
  const pct = Math.round(Number(power.pct))
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) return null
  const low = pct <= LOW_BATTERY_PCT
  return {
    pct,
    low,
    level: low ? 'low' : pct <= 60 ? 'medium' : 'full',
    text: `${pct}%`,
    title: low ? `Bateria em ${pct}% · fora da tomada, ligue o carregador` : `Bateria em ${pct}% · fora da tomada`,
  }
}

/**
 * O item "Bateria" dos Ajustes vale no notch e no dock, menos no dock com os ícones de status ligados: lá a bateria já está
 * no botão de status (Dock › Ícones de status), e dois indicadores do mesmo assunto não aparecem juntos.
 */
export function batteryItemOn(closedBattery: boolean, docked: boolean, dockStatusOn: boolean): boolean {
  return closedBattery && !(docked && dockStatusOn)
}
