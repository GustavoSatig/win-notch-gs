import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronUp, Columns2, Copy, Eye, EyeOff, Laptop, LoaderCircle, MonitorUp, Network, Plane, Router, Shield, ShieldCheck, type LucideIcon } from 'lucide-react'
import { MenuRow } from './menu-parts'
import { VpnList } from './vpn-list'
import { useQuickSettings } from '../hooks/use-quick-settings'
import { useCan } from '../hooks/use-capabilities'
import { useTailscale } from '../hooks/use-tailscale'
import { useVpn } from '../hooks/use-vpn'
import { TAILSCALE_PHONE_WARNING } from '../lib/tailscale'
import { activeVpnCount, vpnPillDetail } from '../lib/vpn'
import { DISPLAY_MODES, DISPLAY_UNAVAILABLE, hotspotInline, hotspotReasonText, type DisplayMode, type QuickState } from '../lib/quick-settings'

// Anel de foco do teclado
const FOCUS = 'focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none'
const POPOVER = 'absolute bottom-[calc(100%+6px)] z-30 rounded-xl bg-[#121219] p-1 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_6px_18px_rgb(0_0_0/0.45)]'
const REVEAL_MS = 20000 // a senha do hotspot some da tela sozinha

const MODE_ICON: Record<DisplayMode, LucideIcon> = { internal: Laptop, clone: Copy, extend: Columns2, external: MonitorUp }

type Popover = 'hotspot' | 'display' | 'vpn' | null

// Fileira da aba Note: Modo avião, Hotspot (nome da rede, conectados, senha) e Projetar (Só esta tela, Duplicar, Estender, Só a segunda).
// Só entra com a capacidade quickSettings (Windows); o host lê o estado enquanto ela está na tela.
export function QuickToggles() {
  const { state, password, setAirplane, setHotspot, project, requestPassword, clearPassword } = useQuickSettings()
  const [open, setOpen] = useState<Popover>(null)
  const [revealed, setRevealed] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const canTailscale = useCan('tailscale') // sem o tailscale.exe a chave não aparece
  const canVpn = useCan('vpn')
  const { info: vpnInfo } = useVpn(canVpn) // o host só lê as placas enquanto esta fileira está na tela
  const vpnItems = vpnInfo.items
  const showVpn = canVpn && vpnInfo.available && vpnItems.length > 0 // sem nenhuma VPN na máquina a pílula não aparece e a fileira fica como era

  const closePopover = useCallback(() => {
    setOpen(null)
    setRevealed(false)
    clearPassword()
  }, [clearPassword])

  // Folha aberta: fecha ao apertar fora e com Esc (só a folha, não o notch)
  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closePopover()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      closePopover()
    }
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open, closePopover])

  // Senha à mostra: esconde sozinha depois de um tempo
  useEffect(() => {
    if (!revealed) return
    const timer = window.setTimeout(() => {
      setRevealed(false)
      clearPassword()
    }, REVEAL_MS)
    return () => window.clearTimeout(timer)
  }, [revealed, clearPassword])

  const toggleOpen = (which: Exclude<Popover, null>) => {
    if (open === which) closePopover()
    else {
      setRevealed(false)
      clearPassword()
      setOpen(which)
    }
  }
  const togglePassword = () => {
    if (revealed) {
      setRevealed(false)
      clearPassword()
    } else {
      setRevealed(true)
      requestPassword()
    }
  }

  const q = state
  const hotspot = q?.hotspot
  const display = q?.display

  return (
    <div ref={rootRef} className="grid grid-cols-[1fr_1.35fr_1.15fr] gap-x-2 gap-y-1.5" data-part="quick-toggles">
      <Pill
        on={Boolean(q?.airplane.on)}
        disabled={!q?.airplane.available}
        icon={<Plane size={14} />}
        label="Modo avião"
        title={q ? `Modo avião: ${q.airplane.on ? 'ligado' : 'desligado'}` : 'Modo avião'}
        onClick={() => q && setAirplane(!q.airplane.on)}
      />

      {/* Hotspot: o botão liga e desliga; a setinha abre a folha com o nome da rede, os conectados e a senha */}
      <div className="relative grid min-w-0">
        <Pill
          on={Boolean(hotspot?.on)}
          disabled={!hotspot?.available || hotspot.busy}
          busy={hotspot?.busy}
          icon={<Router size={14} />}
          label="Hotspot"
          detail={hotspot ? hotspotInline(hotspot) : ''}
          title={hotspot ? `Hotspot: ${hotspot.reason ? hotspotReasonText(hotspot.reason) : hotspot.on ? 'ligado' : 'desligado'}` : 'Hotspot'}
          onClick={() => hotspot && setHotspot(!hotspot.on)}
          className="pr-7"
        />
        <button
          type="button"
          aria-label="Hotspot: detalhes"
          aria-expanded={open === 'hotspot'}
          title="Hotspot: rede, conectados e senha"
          onClick={() => toggleOpen('hotspot')}
          className={`absolute inset-y-0 right-0 grid w-7 place-items-center rounded-r-full border-l transition ${FOCUS} ${
            hotspot?.on ? 'border-black/10 text-black/55 hover:bg-white hover:text-black' : 'border-white/10 text-white/55 hover:bg-white/[0.14] hover:text-white'
          }`}
        >
          <ChevronUp size={14} className={`transition-transform ${open === 'hotspot' ? 'rotate-180' : ''}`} />
        </button>
        {open === 'hotspot' && hotspot && (
          <HotspotSheet hotspot={hotspot} revealed={revealed} password={password} onTogglePassword={togglePassword} onToggle={() => setHotspot(!hotspot.on)} />
        )}
      </div>

      {/* Projetar: a folha lista as 4 formas e marca a atual */}
      <div className="relative grid min-w-0">
        <Pill
          on={false}
          disabled={!display}
          busy={display?.busy}
          icon={<MonitorUp size={14} />}
          label="Projetar"
          detail={display?.busy ? 'Aplicando…' : ''}
          title={display ? (display.available ? 'Projetar a tela' : `Projetar: ${DISPLAY_UNAVAILABLE}`) : 'Projetar a tela'}
          aria-haspopup="menu"
          aria-expanded={open === 'display'}
          onClick={() => toggleOpen('display')}
        />
        {open === 'display' && display && (
          <div role="menu" className={`${POPOVER} right-0 w-max min-w-[170px]`}>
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
                    closePopover()
                    if (!current) project(m.mode)
                  }}
                />
              )
            })}
          </div>
        )}
      </div>

      {canTailscale && <TailscaleToggle narrow={showVpn} />}

      {/* VPN: a pílula acende se alguma está ligada; a folha lista todas (só leitura, o controle é pelo app da VPN) */}
      {showVpn && (
        <div className={`relative grid min-w-0 ${canTailscale ? 'col-span-1' : 'col-span-3'}`} data-part="vpn-toggle">
          <Pill
            on={activeVpnCount(vpnItems) > 0}
            icon={activeVpnCount(vpnItems) > 0 ? <ShieldCheck size={14} /> : <Shield size={14} />}
            label="VPN"
            detail={vpnPillDetail(vpnItems)}
            title={`VPN: ${vpnPillDetail(vpnItems)}`}
            aria-haspopup="menu"
            aria-expanded={open === 'vpn'}
            onClick={() => toggleOpen('vpn')}
          />
          {open === 'vpn' && (
            <div role="dialog" aria-label="VPNs" className={`${POPOVER} right-0 flex w-[250px] flex-col gap-1 p-2`}>
              <span className="px-1.5 text-[12.5px] font-semibold text-white">VPNs</span>
              <div className="notch-scroll max-h-[152px] overflow-y-auto">
                <VpnList items={vpnItems} compact />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Liga e desliga o Tailscale sem abrir o app (sem admin). Desligar com o celular ligado nos Ajustes pede confirmação.
// `narrow`: a pílula VPN divide a fileira com ele (ele ocupa 2 colunas e a VPN 1); sozinho ele ocupa as 3
function TailscaleToggle({ narrow }: { narrow: boolean }) {
  const { view, confirming, press, confirm, cancel } = useTailscale()
  return (
    <div className={`relative grid min-w-0 ${narrow ? 'col-span-2' : 'col-span-3'}`} data-part="tailscale-toggle">
      <Pill
        on={view.on}
        busy={view.busy}
        disabled={view.next === null}
        icon={<Network size={14} />}
        label="Tailscale"
        detail={view.label}
        title={`Tailscale: ${view.hint}`}
        onClick={confirming ? cancel : press}
      />
      {confirming && (
        <div role="alertdialog" aria-label="Desligar o Tailscale" className={`${POPOVER} inset-x-0 flex flex-col gap-1.5 p-2.5`}>
          <p className="text-[11.5px] leading-snug text-white/80">{TAILSCALE_PHONE_WARNING}</p>
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={cancel} className={`h-6 rounded-full bg-white/[0.1] px-2.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/[0.18] ${FOCUS}`}>
              Cancelar
            </button>
            <button type="button" onClick={confirm} className={`h-6 rounded-full bg-rose-400/80 px-2.5 text-[11px] font-semibold text-black transition hover:bg-rose-300 ${FOCUS}`}>
              Desligar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

interface PillProps {
  on: boolean
  disabled?: boolean
  busy?: boolean
  icon: ReactNode
  label: string
  detail?: string
  title: string
  onClick: () => void
  className?: string
  'aria-haspopup'?: 'menu'
  'aria-expanded'?: boolean
}

// Botão baixo (h-7): aceso (branco) quando ligado; a segunda palavra é o detalhe (conectados, "Aplicando…")
function Pill({ on, disabled, busy, icon, label, detail, title, onClick, className = '', ...aria }: PillProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={label}
      aria-pressed={aria['aria-haspopup'] ? undefined : on}
      onClick={onClick}
      {...aria}
      className={`flex h-7 min-w-0 items-center gap-1.5 rounded-full pl-2.5 pr-2 text-left text-[11.5px] font-semibold tracking-tight transition disabled:cursor-default disabled:opacity-45 ${FOCUS} ${className} ${
        on ? 'bg-white/90 text-black enabled:hover:bg-white' : 'bg-white/[0.06] text-white/80 enabled:hover:bg-white/[0.11]'
      }`}
    >
      <span className="shrink-0">{busy ? <LoaderCircle size={14} className="animate-spin" /> : icon}</span>
      <span className="shrink-0">{label}</span>
      {detail && <span className={`min-w-0 truncate text-[10.5px] font-normal tabular-nums ${on ? 'text-black/60' : 'text-white/50'}`}>{detail}</span>}
    </button>
  )
}

interface HotspotSheetProps {
  hotspot: QuickState['hotspot']
  revealed: boolean
  password: string | null | undefined
  onTogglePassword: () => void
  onToggle: () => void
}

// Folha do hotspot: nome da rede, quantos estão conectados, a senha (só a pedido) e, se não dá, o porquê
function HotspotSheet({ hotspot, revealed, password, onTogglePassword, onToggle }: HotspotSheetProps) {
  const reasonText = hotspot.reason ? hotspotReasonText(hotspot.reason) : null
  return (
    <div role="dialog" aria-label="Hotspot" className={`${POPOVER} left-0 flex w-[236px] flex-col gap-1.5 p-2.5`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold text-white">Zona Wi-Fi</span>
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
