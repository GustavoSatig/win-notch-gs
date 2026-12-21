import { LoaderCircle, Shield, ShieldCheck, ShieldQuestion, TriangleAlert } from 'lucide-react'
import { describeConnection, describeVpn, type VpnConnection, type VpnItem } from '../lib/vpn'

// Linhas da tela de VPNs. Só leitura: a parte 2 não liga nem desliga nada (o botão "Abrir no FortiClient" fica no cabeçalho do grupo)

interface ConnectionRowProps {
  connection: VpnConnection
  /** dica ao passar o mouse (ex.: o que ainda não existe nesta parte) */
  hint?: string
}

/** Uma conexão salva (perfil do OpenVPN, SSL VPN ou IPsec do FortiClient): nome, tipo e estado */
export function ConnectionRow({ connection, hint }: ConnectionRowProps) {
  const view = describeConnection(connection)
  return (
    <li
      title={hint ? `${connection.name}: ${hint}` : connection.name}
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
            view.subtitle
          )}
        </span>
      </span>
    </li>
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
