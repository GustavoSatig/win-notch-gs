import { Gamepad2, Headphones, Keyboard, Mouse, Zap } from 'lucide-react'
import { StatCell, SYSTEM_ICON } from './system-cells'
import { batteryColor, isLow, KIND_LABEL, type Accessory, type AccessoryKind } from '../lib/accessories'

const ICONS: Record<AccessoryKind, typeof Mouse> = { mouse: Mouse, keyboard: Keyboard, headset: Headphones, controller: Gamepad2 }

export function AccessoryIcon({ kind, size = 13 }: { kind: AccessoryKind; size?: number }) {
  const Icon = ICONS[kind]
  return <Icon size={size} />
}

// Célula do cartão Sistema (aba Controle), nas células livres da grade de números: um acessório ligado, igual às de CPU e RAM
// (ícone e tipo à esquerda, % à direita com o raio quando carrega, barra de 3 px embaixo; "conectado" quando não informa bateria; vermelho abaixo de 15%)
export function AccessoryCell({ device: d }: { device: Accessory }) {
  const icon = <AccessoryIcon kind={d.kind} size={SYSTEM_ICON} />
  if (!d.hasBattery) {
    return <StatCell part="accessory" icon={icon} label={KIND_LABEL[d.kind]} value="conectado" title={`${KIND_LABEL[d.kind]}: ${d.name} · conectado (não informa bateria)`} />
  }
  return (
    <StatCell
      part="accessory"
      icon={icon}
      label={KIND_LABEL[d.kind]}
      value={
        <>
          {d.level !== null ? `${d.level}%` : '–'}
          {d.charging && <Zap size={SYSTEM_ICON} className="shrink-0 text-emerald-300" />}
        </>
      }
      pct={d.level ?? undefined}
      color={batteryColor(d)}
      low={isLow(d)}
      title={`${KIND_LABEL[d.kind]}: ${d.name} · ${d.level !== null ? `${d.level}%` : 'nível desconhecido'}${d.charging ? ' · carregando' : ''}`}
    />
  )
}
