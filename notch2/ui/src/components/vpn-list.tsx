import { LoaderCircle, Shield, ShieldCheck } from 'lucide-react'
import { describeVpn, VPN_EMPTY_TEXT, type VpnItem } from '../lib/vpn'

interface VpnListProps {
  items: VpnItem[]
  /** versão da folha da aba Note: linhas um pouco mais baixas */
  compact?: boolean
}

// As VPNs da máquina e quais estão ligadas (folha da pílula VPN da aba Note). Só leitura: sem interruptor, a dica explica
export function VpnList({ items, compact = false }: VpnListProps) {
  if (items.length === 0) return <p className="px-1.5 py-1 text-[11.5px] text-white/40">{VPN_EMPTY_TEXT}</p>
  return (
    <ul className="flex flex-col gap-0.5" data-part="vpn-list">
      {items.map((item) => (
        <VpnRow key={item.id} item={item} compact={compact} />
      ))}
    </ul>
  )
}

function VpnRow({ item, compact }: { item: VpnItem; compact: boolean }) {
  const view = describeVpn(item)
  return (
    <li
      title={`${item.name}: ${view.hint}`}
      data-part="vpn-row"
      data-state={item.state}
      className={`flex items-center gap-2.5 rounded-xl px-1.5 ${compact ? 'py-[2px]' : 'py-[3px]'}`}
    >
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
