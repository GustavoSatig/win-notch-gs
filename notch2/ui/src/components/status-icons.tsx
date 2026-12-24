import { useEffect, useRef } from 'react'
import { Battery, BatteryCharging, BatteryLow, Bell, Cable, Lock, Volume1, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react'
import { send } from '../lib/bridge'
import { bellLabel } from '../lib/surface-items'
import { dockKeyboardLabel, dockStatusTitle, nextLayout, nextVolume, type DockStatus } from '../lib/dock'

// Rede, som, bateria, teclado e o sino de avisos: o dock e o notch (item "Rede, som, bateria e teclado" e "Sino") desenham os mesmos botões.
// `compact`: no notch fechado (34 px de altura) os botões ficam mais baixos

const buttonHeight = (compact: boolean) => (compact ? 'h-6' : 'h-8')

// Rede, som e bateria: um botão só (abre a aba Note). A roda do mouse em cima muda o volume.
// `ownWheel` false: quem cuida da roda é o notch inteiro (hooks/use-wheel-volume.ts); os dois juntos andariam em dobro
export function StatusIcons({ status, onClick, compact = false, ownWheel = true }: { status: DockStatus; onClick: () => void; compact?: boolean; ownWheel?: boolean }) {
  // Volume que a roda já pediu e o host ainda não confirmou (vários passos seguidos partem do último, não do status velho)
  const asked = useRef<number | null>(null)
  useEffect(() => {
    asked.current = null
  }, [status.volume])
  const Net = status.net === 'wifi' ? Wifi : status.net === 'cable' ? Cable : WifiOff
  const Vol = status.muted ? VolumeX : (status.volume ?? 0) < 40 ? Volume1 : Volume2
  const low = status.battery !== null && status.battery <= 20 && !status.charging
  const Bat = status.charging ? BatteryCharging : low ? BatteryLow : Battery
  return (
    <button
      type="button"
      data-dock-item
      title={dockStatusTitle(status)}
      aria-label="Rede, som e bateria"
      onClick={onClick}
      onWheel={(event) => {
        if (!ownWheel || status.volume === null) return
        const from = asked.current ?? status.volume
        const to = nextVolume(from, event.deltaY)
        if (to === from) return
        asked.current = to
        send({ type: 'volume', value: to })
      }}
      className={`flex ${buttonHeight(compact)} shrink-0 items-center gap-1.5 rounded-lg px-1.5 text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95`}
    >
      <span className="relative flex">
        <Net size={14} className={status.net === 'none' ? 'text-white/35' : undefined} />
        {/* VPN de cliente ligada: cadeado de 8 px no canto do ícone de rede (a contagem fica na dica) */}
        {(status.vpn ?? 0) > 0 && <Lock size={8} strokeWidth={3} data-dock-vpn className="absolute -right-1 -bottom-0.5 rounded-[2px] bg-black/70 text-emerald-300" />}
      </span>
      {status.volume !== null && <Vol size={14} className={status.muted ? 'text-white/35' : undefined} />}
      {status.battery !== null && (
        <span className={`flex items-center gap-0.5 ${low ? 'text-rose-300' : ''}`}>
          <Bat size={14} />
          <span className="text-[11px] font-semibold tabular-nums">{status.battery}%</span>
        </span>
      )}
    </button>
  )
}

// Indicador do teclado ("ABNT", "US"): só com mais de um layout instalado; clicar troca para o próximo (na janela em primeiro plano)
export function KeyboardLayout({ kb, compact = false }: { kb: NonNullable<DockStatus['kb']>; compact?: boolean }) {
  const label = dockKeyboardLabel(kb)
  const name = kb.layouts.find((l) => l.id === kb.current)?.name
  return (
    <button
      type="button"
      data-dock-item
      title={`Teclado: ${name || label} (clique troca)`}
      aria-label={`Teclado ${label}: trocar o layout`}
      onClick={() => {
        const id = nextLayout(kb)
        if (id) send({ type: 'kbLayout', id })
      }}
      className={`grid ${buttonHeight(compact)} shrink-0 place-items-center rounded-lg px-1.5 text-[11px] font-semibold text-white/70 transition hover:bg-white/10 hover:text-white active:scale-95`}
    >
      {label}
    </button>
  )
}

/** Sino de avisos com o ponto âmbar dos não vistos (o do dock usa o DockButton, que tem o mesmo desenho) */

export function NoticesBell({ unread, onClick, compact = false }: { unread: number; onClick: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      data-dock-item
      title={bellLabel(unread)}
      aria-label={bellLabel(unread)}
      onClick={onClick}
      className={`grid ${buttonHeight(compact)} w-7 shrink-0 place-items-center rounded-lg text-white/65 transition hover:bg-white/10 hover:text-white active:scale-95`}
    >
      <span className="relative grid place-items-center">
        <Bell size={14} />
        {unread > 0 && <span className="absolute -top-0.5 -right-0.5 size-[6px] rounded-full bg-amber-300 ring-2 ring-[color:var(--bg-mid,#0d0d12)]" />}
      </span>
    </button>
  )
}
