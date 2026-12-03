import { Gamepad2, Headphones, Keyboard, Mouse, Zap } from 'lucide-react'
import { batteryColor, isLow, KIND_LABEL, type Accessory, type AccessoryKind } from '../lib/accessories'

const ICONS: Record<AccessoryKind, typeof Mouse> = { mouse: Mouse, keyboard: Keyboard, headset: Headphones, controller: Gamepad2 }

export function AccessoryIcon({ kind, size = 13 }: { kind: AccessoryKind; size?: number }) {
  const Icon = ICONS[kind]
  return <Icon size={size} />
}

// Linha da aba Note: um chip por acessório ligado (ícone, % e raio quando carrega; "conectado" quando não informa bateria)
export function AccessoryRow({ devices }: { devices: Accessory[] }) {
  if (!devices.length) return null
  return (
    <div className="flex gap-1">
      {devices.map((d) =>
        !d.hasBattery ? (
          <div
            key={d.id}
            title={`${KIND_LABEL[d.kind]}: ${d.name} · conectado (não informa bateria)`}
            className="flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.05] px-2 text-[11.5px] font-semibold text-white/75"
          >
            <span className="shrink-0 text-white/50">
              <AccessoryIcon kind={d.kind} />
            </span>
            <span className="truncate">conectado</span>
          </div>
        ) : (
          <div
            key={d.id}
            title={`${KIND_LABEL[d.kind]}: ${d.name} · ${d.level !== null ? `${d.level}%` : 'nível desconhecido'}${d.charging ? ' · carregando' : ''}`}
            className={`flex h-7 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[11.5px] font-semibold tabular-nums ${
              isLow(d) ? 'bg-rose-500/15 text-rose-200' : 'bg-white/[0.05] text-white/75'
            }`}
          >
            <span className="shrink-0 text-white/50">
              <AccessoryIcon kind={d.kind} />
            </span>
            <span className="relative h-[7px] w-4 shrink-0 rounded-[2px] ring-1 ring-white/35">
              <span className="absolute inset-y-px left-px rounded-[1px]" style={{ width: `calc(${Math.max(8, d.level ?? 0)}% - 2px)`, background: batteryColor(d) }} />
            </span>
            <span>{d.level !== null ? `${d.level}%` : '–'}</span>
            {d.charging && <Zap size={11} className="shrink-0 text-emerald-300" />}
          </div>
        ),
      )}
    </div>
  )
}
