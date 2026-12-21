import { useEffect, useState } from 'react'
import { LoaderCircle, Shield, ShieldCheck, ShieldQuestion, TriangleAlert } from 'lucide-react'
import { canRetry, connectingText, describeConnection, describeVpn, VPN_BUSY_HINT, type VpnConnection, type VpnItem } from '../lib/vpn'

// Linhas da tela de VPNs. O OpenVPN (control `toggle`) liga e desliga por botão na linha; o resto é só leitura (o "Abrir no FortiClient" fica no cabeçalho do grupo)

/** "Conectando… 12 s": monta quando a conexão começa a conectar e conta os segundos até sair da tela */
function ConnectingText() {
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return <>{connectingText(seconds)}</>
}

interface ConnectionRowProps {
  connection: VpnConnection
  /** o cliente liga e desliga (OpenVPN com o OpenVPN GUI): a linha ganha o botão Conectar / Cancelar / Desconectar */
  controllable?: boolean
  /** o cliente já atende outro pedido: Conectar e Desconectar ficam desativados (o Cancelar da própria linha continua) */
  clientBusy?: boolean
  onConnect?: () => void
  onDisconnect?: () => void
  onCancel?: () => void
}

/** Uma conexão salva (perfil do OpenVPN, SSL VPN ou IPsec do FortiClient): nome, tipo e estado */
export function ConnectionRow({ connection, controllable, clientBusy, onConnect, onDisconnect, onCancel }: ConnectionRowProps) {
  const view = describeConnection(connection)
  const retry = canRetry(connection)
  return (
    <li
      title={connection.name}
      data-part="vpn-conn"
      data-state={connection.state}
      className="flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-[3px]"
    >
      <span className={`grid size-6 shrink-0 place-items-center rounded-full ${view.on ? 'bg-emerald-400/15 text-emerald-300' : view.unknown ? 'bg-amber-300/15 text-amber-200' : 'bg-white/[0.06] text-white/40'}`}>
        {view.busy ? <LoaderCircle size={14} className="animate-spin" /> : view.on ? <ShieldCheck size={15} /> : view.unknown ? <ShieldQuestion size={15} /> : <Shield size={15} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12.5px] font-medium ${view.on ? 'text-white' : view.unknown ? 'text-white/85' : 'text-white/60'}`}>{connection.name}</span>
        <span className={`block truncate text-[10.5px] tabular-nums ${view.error ? 'text-amber-200/90' : 'text-white/40'}`}>
          {view.error ? (
            <span className="inline-flex items-center gap-1">
              <TriangleAlert size={10} />
              {view.error}
            </span>
          ) : (
            connection.state === 'connecting' ? <ConnectingText /> : view.subtitle
          )}
        </span>
      </span>
      {view.last && connection.state === 'off' && !view.error && <span className="shrink-0 rounded-full bg-white/[0.07] px-1.5 text-[9.5px] leading-[15px] text-white/45" data-part="vpn-last">última</span>}
      {controllable && (
        <span className="shrink-0">
          {connection.state === 'connecting' ? (
            <RowButton label="Cancelar" onClick={onCancel} />
          ) : connection.state === 'on' ? (
            <RowButton label="Desconectar" onClick={onDisconnect} disabled={clientBusy} title={clientBusy ? VPN_BUSY_HINT : undefined} />
          ) : connection.state === 'off' ? (
            <RowButton label={retry ? 'Tentar de novo' : 'Conectar'} onClick={onConnect} disabled={clientBusy} title={clientBusy ? VPN_BUSY_HINT : undefined} primary />
          ) : null}
        </span>
      )}
    </li>
  )
}

/** Botão pequeno da linha (Conectar, Cancelar, Desconectar) */
function RowButton({ label, onClick, disabled, title, primary }: { label: string; onClick?: () => void; disabled?: boolean; title?: string; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      data-part="vpn-action"
      className={`h-5 rounded-full px-2 text-[10.5px] font-semibold transition disabled:cursor-default disabled:opacity-40 ${
        primary ? 'bg-white/[0.10] text-white/85 enabled:hover:bg-white/20 enabled:hover:text-white' : 'text-white/60 enabled:hover:bg-white/10 enabled:hover:text-white'
      }`}
    >
      {label}
    </button>
  )
}

/** Um cliente sem lista de conexões (WireGuard, Cisco, GlobalProtect...): a linha é o próprio cliente */
export function ClientRow({ item }: { item: VpnItem }) {
  const view = describeVpn(item)
  return (
    <li title={item.name} data-part="vpn-row" data-state={item.state} className="flex min-w-0 items-center gap-2.5 rounded-xl px-1.5 py-[3px]">
      <span className={`grid size-6 shrink-0 place-items-center rounded-full ${view.on ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.06] text-white/40'}`}>
        {view.busy ? <LoaderCircle size={14} className="animate-spin" /> : view.on ? <ShieldCheck size={15} /> : <Shield size={15} />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12.5px] font-medium ${view.on ? 'text-white' : 'text-white/60'}`}>{item.name}</span>
        <span className="block truncate text-[10.5px] tabular-nums text-white/40">{view.subtitle}</span>
      </span>
    </li>
  )
}
