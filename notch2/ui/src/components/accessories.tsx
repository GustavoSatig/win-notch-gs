import { Gamepad2, Headphones, Keyboard, Mouse, Smartphone, Zap } from 'lucide-react'
import { StatCell, SYSTEM_ICON } from './system-cells'
import { batteryColor, isLow, KIND_LABEL, LOW_BATTERY, type Accessory, type AccessoryKind } from '../lib/accessories'
import { batteryTip, batteryValue, newestBattery, type PhoneDevice } from '../lib/phone'
import { useNow } from '../hooks/use-now'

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

// Célula "Celular" do cartão Sistema, ao lado das dos acessórios: a bateria do aparelho pareado de leitura mais nova ("62% · 14:32", raio quando carrega).
// A leitura é de quando o app esteve aberto, por isso a hora vai sempre junto: até 30 min normal, de 30 min a 24 h esmaecida, depois disso a célula some.
// Não há leitura nem aparelho (iPhone, Firefox, app antigo, ponte reiniciada): a célula não existe. Os minutos andam sozinhos (um relógio de 1 min)
export function PhoneBatteryCell({ devices }: { devices: readonly PhoneDevice[] }) {
  const now = useNow(60_000, devices.some((d) => d.battery))
  const found = newestBattery(devices, now)
  if (!found) return null
  const { device, battery, age } = found
  return (
    <StatCell
      part="phone-battery"
      icon={<Smartphone size={SYSTEM_ICON} />}
      label="Celular"
      value={
        <>
          {batteryValue(battery)}
          {battery.charging && <Zap size={SYSTEM_ICON} className="shrink-0 text-emerald-300" />}
        </>
      }
      pct={battery.level}
      color={battery.charging ? '#34D399' : battery.level < LOW_BATTERY ? '#F87171' : battery.level < 30 ? '#FBBF24' : '#34D399'}
      low={!battery.charging && battery.level < LOW_BATTERY}
      dim={age === 'old'}
      title={batteryTip(device, battery)}
    />
  )
}
