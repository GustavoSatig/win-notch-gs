import { Check, Columns2, Copy, Eye, EyeOff, Laptop, MonitorUp, type LucideIcon } from 'lucide-react'
import { MenuRow } from './menu-parts'
import { VpnList } from './vpn-list'
import { TAILSCALE_PHONE_WARNING } from '../lib/tailscale'
import { DISPLAY_MODES, DISPLAY_UNAVAILABLE, hotspotReasonText, type DisplayMode, type QuickState } from '../lib/quick-settings'
import type { VpnItem } from '../lib/vpn'

// Anel de foco do teclado
const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'

const MODE_ICON: Record<DisplayMode, LucideIcon> = { internal: Laptop, clone: Copy, extend: Columns2, external: MonitorUp }

// Conteúdo das folhas das pílulas de "Conexões". O invólucro (PanelSheet: ‹, título, Esc) e o portal para a coluna da direita ficam no quick-toggles

interface HotspotSheetProps {
  hotspot: QuickState['hotspot']
  revealed: boolean
  password: string | null | undefined
  onTogglePassword: () => void
  onToggle: () => void
}

// Zona Wi-Fi: liga/desliga, nome da rede, quantos estão conectados, a senha (só a pedido) e, se não dá, o porquê
export function HotspotSheetBody({ hotspot, revealed, password, onTogglePassword, onToggle }: HotspotSheetProps) {
  const reasonText = hotspot.reason ? hotspotReasonText(hotspot.reason) : null
  return (
    <div role="dialog" aria-label="Hotspot" className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] text-white/70">{hotspot.on ? 'Ligada' : 'Desligada'}</span>
        <button
          type="button"
          disabled={!hotspot.available || hotspot.busy}
          onClick={onToggle}
          className={`h-6 rounded-full px-2.5 text-[11px] font-semibold transition disabled:cursor-default disabled:opacity-45 ${FOCUS} ${
            hotspot.on ? 'bg-white/90 text-black enabled:hover:bg-white' : 'bg-white/[0.1] text-white/85 enabled:hover:bg-white/[0.18]'
          }`}
        >
          {hotspot.busy ? (hotspot.on ? 'Ligando…' : 'Desligando…') : hotspot.on ? 'Desligar' : 'Ligar'}
        </button>
      </div>
      {reasonText && <p className="rounded-lg bg-amber-400/10 px-2 py-1 text-[11px] text-amber-200">{reasonText}</p>}
      {hotspot.available && (
        <>
          <Line label="Rede" value={hotspot.ssid ?? '–'} />
          <Line label="Conectados" value={hotspot.on ? (hotspot.max > 0 ? `${hotspot.clients} de ${hotspot.max}` : `${hotspot.clients}`) : '–'} />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-white/50">Senha</span>
            <button
              type="button"
              onClick={onTogglePassword}
              className={`flex h-6 items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 text-[11px] font-medium text-white/80 transition hover:bg-white/[0.14] hover:text-white ${FOCUS}`}
            >
              {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
              {revealed ? 'Ocultar senha' : 'Mostrar senha'}
            </button>
          </div>
          {revealed && (
            <p className="rounded-lg bg-white/[0.06] px-2 py-1 font-mono text-[11.5px] break-all text-white/90 select-text" data-part="hotspot-password">
              {password === undefined ? '…' : (password ?? 'O Windows não informou a senha')}
            </p>
          )}
        </>
      )}
    </div>
  )
}

interface DisplaySheetProps {
  display: QuickState['display']
  /** escolheu um modo (o atual não chama: não há o que trocar) */
  onPick: (mode: DisplayMode) => void
}

// Projetar: as 4 formas de usar as telas, com a atual marcada. Com uma tela só (ou aplicando) as opções ficam travadas e a folha diz por quê
export function DisplaySheetBody({ display, onPick }: DisplaySheetProps) {
  return (
    <div role="menu" aria-label="Projetar" className="flex flex-col gap-0.5">
      {!display.available && <p className="px-2.5 py-1.5 text-[11px] text-white/55">{DISPLAY_UNAVAILABLE}</p>}
      {DISPLAY_MODES.map((m) => {
        const Icon = MODE_ICON[m.mode]
        const current = display.mode === m.mode
        return (
          <MenuRow
            key={m.mode}
            role="menuitemradio"
            aria-checked={current}
            icon={current ? <Check size={14} /> : <Icon size={14} />}
            label={m.label}
            active={current}
            disabled={!display.available || display.busy}
            onClick={() => {
              if (!current) onPick(m.mode)
            }}
          />
        )
      })}
    </div>
  )
}

// Lista das VPNs (só leitura; o controle é pelo app da VPN). A rolagem é do PanelSheet
export function VpnSheetBody({ items }: { items: VpnItem[] }) {
  return (
    <div role="dialog" aria-label="VPNs">
      <VpnList items={items} compact />
    </div>
  )
}

// Desligar o Tailscale com o celular ligado nos Ajustes: o celular deixa de alcançar o PC, então pede confirmação
export function TailscaleSheetBody({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  return (
    <div role="alertdialog" aria-label="Desligar o Tailscale" className="flex flex-col gap-2">
      <p className="text-[11.5px] leading-snug text-white/80">{TAILSCALE_PHONE_WARNING}</p>
      <div className="flex justify-end gap-1.5">
        <button type="button" onClick={onCancel} className={`h-6 rounded-full bg-white/[0.1] px-2.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/[0.18] ${FOCUS}`}>
          Cancelar
        </button>
        <button type="button" onClick={onConfirm} className={`h-6 rounded-full bg-rose-400/80 px-2.5 text-[11px] font-semibold text-black transition hover:bg-rose-300 ${FOCUS}`}>
          Desligar
        </button>
      </div>
    </div>
  )
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[11.5px]">
      <span className="shrink-0 text-white/50">{label}</span>
      <span className="min-w-0 truncate font-medium text-white/85 select-text" title={value}>
        {value}
      </span>
    </div>
  )
}
