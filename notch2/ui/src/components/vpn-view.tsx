import { useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ExternalLink, Search } from 'lucide-react'
import { ClientRow, ConnectionRow } from './vpn-list'
import { useVpn } from '../hooks/use-vpn'
import { useScreenShare } from '../hooks/use-screen-share'
import { useTypingField } from '../hooks/use-typing-field'
import {
  clientBusy,
  clientStatus,
  filterConnections,
  maskNames,
  profilesText,
  sortConnections,
  vpnSummary,
  VPN_BUSY_HINT,
  VPN_EMPTY_TEXT,
  VPN_MASKED_TEXT,
  VPN_NO_CONNECTIONS_TEXT,
  VPN_OPEN_APP_HINT,
  type VpnConnection,
  type VpnItem,
} from '../lib/vpn'

interface VpnViewProps {
  onBack: () => void
  /** campo de texto em uso (a busca): segura o painel aberto */
  onTyping: (typing: boolean) => void
}

/** A busca só aparece quando o grupo grande tem mais conexões que isto */
const SEARCH_ABOVE = 6
/** Clientes que têm lista de conexões (o resto é uma linha só) */
const LISTED_KINDS = ['openvpn', 'fortinet']

interface Group {
  item: VpnItem
  /** todas as conexões do cliente */
  all: VpnConnection[]
  /** as que passam na busca, na ordem da tela */
  shown: VpnConnection[]
}

// Tela "VPNs": todas as conexões de cada cliente (OpenVPN, FortiClient...), com busca. O notch liga e desliga os perfis do OpenVPN (pelo OpenVPN GUI, que pede a senha na janela dele) e abre o app do FortiClient.
// Com o celular vendo a tela do PC os nomes viram "Conexão 1…N" e a busca desliga.
export function VpnView({ onBack, onTyping }: VpnViewProps) {
  const { info: raw, openApp, connect, disconnect, cancel } = useVpn()
  const { share } = useScreenShare()
  const masked = share.on
  const info = useMemo(() => (masked ? maskNames(raw) : raw), [raw, masked])
  const [query, setQuery] = useState('')
  const typing = useTypingField(onTyping)
  const needle = masked ? '' : query

  const groups: Group[] = useMemo(
    () =>
      info.items.map((item) => {
        const all = info.connections.filter((c) => c.client === item.id)
        return { item, all, shown: sortConnections(filterConnections(all, needle)) }
      }),
    [info, needle],
  )
  // O grupo com mais conexões vai para o cartão da direita (mais largo); os outros (e os clientes de uma linha só) ficam à esquerda
  const main = groups.reduce<Group | null>((best, g) => (g.all.length > (best?.all.length ?? 0) ? g : best), null)
  const others = groups.filter((g) => g !== main)
  const showSearch = !masked && main !== null && main.all.length > SEARCH_ABOVE
  const single = main !== null && others.length === 0

  const onKeyDown = (event: { key: string; preventDefault: () => void; stopPropagation: () => void; currentTarget: HTMLElement }) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    setQuery('')
    event.currentTarget.blur()
  }

  const search = showSearch ? (
    <label className="relative mb-1 block shrink-0 px-0.5" data-part="vpn-search">
      <Search size={12} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-white/35" />
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onFocus={typing.onFocus}
        onBlur={typing.onBlur}
        onKeyDown={onKeyDown}
        autoComplete="off"
        spellCheck={false}
        placeholder="Buscar conexão"
        aria-label="Buscar conexão"
        className="h-7 w-full min-w-0 rounded-lg bg-white/[0.06] pr-2.5 pl-7 text-[12px] text-white/90 outline-none placeholder:text-white/30 focus:bg-white/[0.09] focus:ring-1 focus:ring-white/20"
      />
    </label>
  ) : null

  const body = (group: Group, columns: boolean) => (
    <GroupBlock key={group.item.id} group={group} columns={columns} filtering={needle.trim().length > 0} onOpenApp={() => openApp(group.item.id)} onConnect={connect} onDisconnect={disconnect} onCancel={cancel} />
  )

  let content: ReactNode
  if (!info.available) content = <Card><p className="px-1.5 py-1 text-[11.5px] text-white/40">Não consegui ler as VPNs agora.</p></Card>
  else if (groups.length === 0) content = <Card><p className="px-1.5 py-1 text-[11.5px] text-white/40">{VPN_EMPTY_TEXT}</p></Card>
  else if (single && main) content = <Card>{search}<Scroll>{body(main, true)}</Scroll></Card>
  else
    content = (
      <>
        <Card>
          <Scroll>{others.map((g) => body(g, false))}</Scroll>
        </Card>
        <Card>
          {search}
          <Scroll>{main ? body(main, false) : null}</Scroll>
        </Card>
      </>
    )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2" data-part="vpn-view">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          VPNs
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40" data-part="vpn-summary">
          {masked ? VPN_MASKED_TEXT : info.available ? vpnSummary(info.items) : ''}
        </span>
        {masked && info.available && info.items.length > 0 && <span className="shrink-0 text-[10.5px] text-white/35">{vpnSummary(info.items)}</span>}
      </div>
      <div className={`grid min-h-0 flex-1 gap-3 ${single || !info.available || groups.length === 0 ? 'grid-cols-1' : 'grid-cols-[1fr_1.4fr]'}`}>{content}</div>
    </div>
  )
}

function Card({ children }: { children: ReactNode }) {
  return <section className="card flex min-h-0 min-w-0 flex-col py-3">{children}</section>
}

function Scroll({ children }: { children: ReactNode }) {
  return <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1.5">{children}</div>
}

interface GroupBlockProps {
  group: Group
  /** linhas em duas colunas (cartão único na largura toda) */
  columns: boolean
  /** a busca está filtrando (muda o texto de "nada achado") */
  filtering: boolean
  onOpenApp: () => void
  onConnect: (id: string) => void
  onDisconnect: (id: string) => void
  onCancel: (id: string) => void
}

// Um cliente: cabeçalho (nome, quantos perfis, botão do app) e as conexões dele
function GroupBlock({ group, columns, filtering, onOpenApp, onConnect, onDisconnect, onCancel }: GroupBlockProps) {
  const { item, all, shown } = group
  const listed = LISTED_KINDS.includes(item.kind)
  const toggle = item.control === 'toggle'
  const busy = clientBusy(item, all)
  const status = toggle ? clientStatus(item, all) : ''
  const sub = item.kind === 'openvpn' && item.profiles ? profilesText(item.profiles) : item.kind === 'fortinet' && all.length > 0 ? `${all.length} ${all.length === 1 ? 'conexão' : 'conexões'}` : ''
  return (
    <div className="flex flex-col gap-0.5" data-part="vpn-group" data-client={item.kind}>
      <p className="flex h-5 items-center justify-between gap-1 px-1 text-[11.5px] font-semibold text-white/60">
        <span className="min-w-0 truncate">
          {item.name}
          {sub && <span className="ml-1.5 font-normal text-white/35">{sub}</span>}
          {status && <span className="ml-1.5 font-normal text-white/50" data-part="vpn-status">{status}</span>}
        </span>
        {toggle && (item.active ?? 0) > 0 && (
          <button
            type="button"
            title={busy ? VPN_BUSY_HINT : 'Desliga todas as conexões do OpenVPN'}
            disabled={busy}
            onClick={() => onDisconnect(item.id)}
            data-part="vpn-disconnect-all"
            className="flex h-5 shrink-0 items-center rounded-full px-2 text-[10.5px] font-semibold text-white/60 transition enabled:hover:bg-white/10 enabled:hover:text-white disabled:cursor-default disabled:opacity-40"
          >
            Desligar todas
          </button>
        )}
        {item.control === 'app' && (
          <button
            type="button"
            title={VPN_OPEN_APP_HINT}
            onClick={onOpenApp}
            data-part="vpn-open-app"
            className="flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold text-white/60 transition hover:bg-white/10 hover:text-white"
          >
            Abrir no FortiClient
            <ExternalLink size={11} />
          </button>
        )}
      </p>
      {!listed ? (
        <ul className="flex flex-col gap-0.5">
          <ClientRow item={item} />
        </ul>
      ) : all.length === 0 ? (
        <p className="px-1.5 py-1 text-[11.5px] text-white/40">{VPN_NO_CONNECTIONS_TEXT}</p>
      ) : shown.length === 0 ? (
        <p className="px-1.5 py-1 text-[11.5px] text-white/40">{filtering ? 'Nada com esse nome.' : VPN_NO_CONNECTIONS_TEXT}</p>
      ) : (
        <ul className={`gap-0.5 ${columns ? 'grid grid-cols-2' : 'flex flex-col'}`} data-part="vpn-list">
          {shown.map((c) => (
            <ConnectionRow
              key={c.id}
              connection={c}
              controllable={toggle}
              clientBusy={busy}
              onConnect={() => onConnect(c.id)}
              onDisconnect={() => onDisconnect(c.id)}
              onCancel={() => onCancel(c.id)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
