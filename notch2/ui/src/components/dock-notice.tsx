import type { ReactNode } from 'react'
import { CircleCheck, Flame, Gamepad2, Gauge, SendHorizontal, ShieldAlert, X } from 'lucide-react'
import { AccessoryIcon } from './accessories'
import { KIND_LABEL, type Accessory } from '../lib/accessories'
import type { ClaudeSession } from '../lib/claude'
import type { QueueSent } from '../lib/queue'
import type { GameSummary } from '../lib/settings'
import { alertTitle, levelColor, type UsageAlert } from '../lib/usage'
import { DOCK_NOTICE_MAX_W } from '../lib/dock'
import { noticeText, noticeTitle, type PrinterNotice } from '../lib/printer'
import { VPN_DROPPED_TITLE, vpnCountText, vpnNoticeDetail, vpnNoticeTitle, type VpnNotice } from '../lib/vpn'

/** Aviso de baixa prioridade: no modo dock ele vira um trecho ao lado do Neko, sem tirar o dock da tela */
export type DockNoticeData =
  | { kind: 'done'; session: ClaudeSession }
  | { kind: 'sent'; sent: QueueSent; label: string }
  | { kind: 'battery'; device: Accessory }
  | { kind: 'usage'; alert: UsageAlert }
  | { kind: 'summary'; summary: GameSummary }
  | { kind: 'printer'; notice: PrinterNotice; name: string }
  | { kind: 'vpnGame'; notice: VpnNotice }

// lead e tail ficam inteiros; só o main encolhe (com reticências) quando falta espaço
interface NoticeParts {
  icon: ReactNode
  lead?: ReactNode
  main?: string
  tail?: ReactNode
  title: string
}

function describe(data: DockNoticeData): NoticeParts {
  switch (data.kind) {
    case 'vpnGame':
      return {
        icon: <ShieldAlert size={14} className={data.notice.reason === 'dropped' ? 'text-rose-300' : 'text-amber-300'} />,
        // O trecho é estreito: só a contagem no Modo Jogo, ou "A VPN caiu" na queda (os clientes e o aviso do ping vão na dica)
        main: data.notice.reason === 'dropped' ? VPN_DROPPED_TITLE : vpnCountText(data.notice.count),
        title: `${vpnNoticeTitle(data.notice)}\n${vpnNoticeDetail(data.notice)}`,
      }
    case 'done': {
      const name = data.session.topic || data.session.project
      return {
        icon: <CircleCheck size={14} className="text-emerald-300" />,
        main: name,
        tail: <span className="font-normal text-emerald-300">terminou</span>,
        title: `${name} terminou${data.session.summary ? `\n${data.session.summary}` : ''}`,
      }
    }
    case 'sent':
      return {
        icon: <SendHorizontal size={13} className="text-sky-300" />,
        lead: (
          <>
            Fila <span className="font-normal text-sky-300">→</span>
          </>
        ),
        main: data.label,
        title: `Fila → ${data.label}\n${data.sent.text}`,
      }
    case 'battery':
      return {
        icon: <AccessoryIcon kind={data.device.kind} size={14} />,
        lead: KIND_LABEL[data.device.kind],
        tail: <span className="text-rose-300">{data.device.level}%</span>,
        title: `${KIND_LABEL[data.device.kind]} com ${data.device.level}% de bateria · ${data.device.name}`,
      }
    case 'usage':
      return {
        icon: <Gauge size={14} style={{ color: levelColor(data.alert.back ? 0 : data.alert.percent) }} />,
        // O trecho é estreito: quando o limite voltou, só "Limite voltou" (o texto inteiro vai na dica)
        main: data.alert.back ? 'Limite voltou' : alertTitle(data.alert),
        title: alertTitle(data.alert),
      }
    case 'summary': {
      const s = data.summary
      return {
        icon: <Gamepad2 size={14} className="text-emerald-300" />,
        main: s.app,
        tail: <span className="font-normal text-emerald-300">{s.avg} FPS</span>,
        title: `${s.app} · média ${s.avg} FPS · 1% low ${s.low}${s.gpuMax !== null ? ` · GPU máx ${s.gpuMax}°C` : ''}`,
      }
    }
    case 'printer': {
      const hot = data.notice.kind === 'hotIdle'
      const text = noticeText(data.notice)
      return {
        icon: hot ? <Flame size={14} className="text-amber-300" /> : <CircleCheck size={14} className="text-emerald-300" />,
        // O trecho é estreito: só a palavra-chave (nome, tempo e temperaturas vão na dica)
        main: hot ? 'Aquecida' : 'Terminou',
        title: text ? `${noticeTitle(data.notice, data.name)}\n${text}` : noticeTitle(data.notice, data.name),
      }
    }
  }
}

// Trecho do aviso ao lado do Neko (até 260 px): clicar abre o painel, o × dispensa
export function DockNotice({ data, maxWidth = DOCK_NOTICE_MAX_W, onOpen, onDismiss }: { data: DockNoticeData; maxWidth?: number; onOpen: () => void; onDismiss: () => void }) {
  const { icon, lead, main, tail, title } = describe(data)
  return (
    <div className="flex h-7 shrink-0 items-center rounded-full bg-white/[0.07]" style={{ maxWidth }}>
      <button
        type="button"
        data-dock-item
        title={title}
        onClick={onOpen}
        className="flex h-7 min-w-0 items-center gap-1.5 rounded-full pr-1 pl-2.5 text-[12px] font-semibold text-white/90 transition hover:text-white"
      >
        <span className="shrink-0">{icon}</span>
        {lead && <span className="shrink-0">{lead}</span>}
        {main && <span className="min-w-0 truncate">{main}</span>}
        {tail && <span className="shrink-0">{tail}</span>}
      </button>
      <button
        type="button"
        data-dock-item
        title="Dispensar"
        aria-label="Dispensar aviso"
        onClick={onDismiss}
        className="grid size-7 shrink-0 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
      >
        <X size={12} />
      </button>
    </div>
  )
}
