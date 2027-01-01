import { useEffect, useState, type ReactNode } from 'react'
import { AlarmClock, BatteryLow, Bell, BellOff, Bot, Briefcase, CalendarClock, ChevronLeft, Gamepad2, Gauge, Mail, Printer, ShieldAlert, Sparkles, SquareTerminal, Timer, Trash2, Video, Workflow } from 'lucide-react'
import { clearNotices, markNoticesSeen, type Notice, type NoticeSource } from '../lib/notices'
import { feedCount, whenLabel } from '../lib/notif-feed'
import { useNotifFeed } from '../hooks/use-notif-feed'
import { NotifFeedView } from './notif-feed-view'
import { useReminderList } from '../hooks/use-reminders'
import { whenLabel as reminderWhen } from '../lib/reminders'
import { removeReminder } from '../lib/reminders-store'
import { useQuietState } from '../hooks/use-quiet'
import { manualLine, REASON_LABEL, QUIET_HOUR_MS } from '../lib/quiet'
import { startManual, stopManual } from '../lib/quiet-store'

/** Pedido de quem abriu os Avisos já na seção Windows (selo ou menu de um app do dock): o filtro é a chave do app no dock; key muda a cada pedido */
export interface NoticesRequest {
  filter: string | null
  key: number
}

interface NoticesViewProps {
  notices: Notice[]
  now: Date
  onJoinCall: (url: string) => void
  /** "Ver" do aviso de atualização: a lista de novidades (Ajustes › Sobre) */
  onOpenNews: () => void
  onBack: () => void
  /** a seção Windows existe (capacidade notifList) */
  windows: boolean
  request: NoticesRequest | null
  /** depois de abrir o app de uma notificação */
  onClosePanel: () => void
}

const ICONS: Record<NoticeSource, typeof Bell> = { meeting: CalendarClock, battery: BatteryLow, email: Mail, usage: Gauge, agent: Workflow, work: Briefcase, printer: Printer, vpn: ShieldAlert, reminder: AlarmClock, focus: Timer, claude: Bot, game: Gamepad2, script: SquareTerminal, news: Sparkles }
const SOURCE_COLOR: Record<NoticeSource, string> = { meeting: '#7DD3FC', battery: '#FDA4AF', email: '#C4B5FD', usage: '#FCD34D', agent: '#A78BFA', work: '#93C5FD', printer: '#FDBA74', vpn: '#FCD34D', reminder: '#7DD3FC', focus: '#FCD34D', claude: '#A78BFA', game: '#4ADE80', script: '#A1A1AA', news: '#34D399' }

// Central de avisos: duas seções. "Notch": os últimos avisos do notch (reuniões, bateria, uso da IA, subagentes), do mais novo para o mais velho.
// "Windows": as notificações pendentes na Central do Windows (notif-feed-view.tsx), só com a capacidade notifList.
export function NoticesView({ notices, now, onJoinCall, onOpenNews, onBack, windows, request, onClosePanel }: NoticesViewProps) {
  // Seção escolhida (null = automática: Windows quando o notch não tem aviso e o Windows tem) e filtro por app do dock; o pedido do selo/menu entra já assim
  const [tab, setTab] = useState<'notch' | 'windows' | null>(request ? 'windows' : null)
  const [filter, setFilter] = useState<string | null>(request ? request.filter : null)
  // Com os Avisos abertos o host lê o texto das notificações (só enquanto a tela está aberta); só vai para a tela
  const { feed, hide, hideApp, restore, open } = useNotifFeed(windows)
  const windowsCount = feedCount(feed)
  const quiet = useQuietState()
  const shown: 'notch' | 'windows' = !windows ? 'notch' : (tab ?? (notices.length === 0 && windowsCount > 0 ? 'windows' : 'notch'))

  // Abriu a lista: o que está nela deixa de ser novo (sai o pontinho do sino)
  useEffect(() => {
    markNoticesSeen()
    return () => markNoticesSeen()
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Avisos
        </button>
        {windows && (
          <nav className="flex gap-0.5 rounded-full bg-white/[0.05] p-0.5" aria-label="Seção dos avisos">
            <SectionButton active={shown === 'notch'} onClick={() => setTab('notch')}>
              Notch
            </SectionButton>
            <SectionButton active={shown === 'windows'} onClick={() => setTab('windows')}>
              Windows
              {windowsCount > 0 && <span className="ml-1 text-white/50 tabular-nums">{windowsCount}</span>}
            </SectionButton>
          </nav>
        )}
        {shown === 'notch' && <span className="text-[11.5px] text-white/40">últimos {notices.length || ''}</span>}
        <span className="flex-1" />
        <SilenceControl quiet={quiet} />
        {shown === 'notch' && notices.length > 0 && (
          <button
            type="button"
            onClick={clearNotices}
            className="flex h-6 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-rose-200"
          >
            <Trash2 size={12} />
            Limpar
          </button>
        )}
      </div>

      <section className="card flex min-h-0 flex-1 flex-col py-2">
        {shown === 'windows' ? (
          <NotifFeedView feed={feed} filter={filter} onClearFilter={() => setFilter(null)} now={now} actions={{ hide, hideApp, restore, open }} onOpened={onClosePanel} />
        ) : (
          <NoticesList notices={notices} now={now} onJoinCall={onJoinCall} onOpenNews={onOpenNews} />
        )}
      </section>
    </div>
  )
}

/** Conteúdo da seção "Notch": os lembretes que esperam no topo e os avisos, do mais novo para o mais velho (ou o texto de lista vazia) */
export function NoticesList({ notices, now, onJoinCall, onOpenNews }: Pick<NoticesViewProps, 'notices' | 'now' | 'onJoinCall' | 'onOpenNews'>) {
  const reminders = useReminderList() // os que ainda vão disparar (bloco no topo, com Cancelar)
  if (notices.length === 0 && reminders.length === 0) {
    return (
      <div className="grid flex-1 place-items-center px-6 text-center text-[11.5px] leading-snug text-white/40">
        Nenhum aviso por enquanto. Reuniões, bateria baixa, uso da IA, subagentes e lembretes aparecem aqui.
      </div>
    )
  }
  return (
    <ul className="notch-scroll -mr-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1.5">
      {reminders.length > 0 && (
        <li data-reminders-block>
          <p className="px-1.5 pt-0.5 pb-0.5 text-[11px] font-semibold text-white/50">Lembretes</p>
          <ul>
            {reminders.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1">
                <span className="grid size-7 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${SOURCE_COLOR.reminder} 16%, transparent)`, color: SOURCE_COLOR.reminder }}>
                  {r.timer ? <Timer size={14} /> : <AlarmClock size={14} />}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/90" title={r.text}>
                  {r.text}
                </span>
                <span className="shrink-0 text-[10.5px] text-white/55 tabular-nums">{reminderWhen(r.at, now.getTime())}</span>
                <button
                  type="button"
                  onClick={() => removeReminder(r.id)}
                  className="flex h-6 shrink-0 items-center rounded-full px-2.5 text-[11px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-rose-200"
                >
                  Cancelar
                </button>
              </li>
            ))}
          </ul>
        </li>
      )}
      {notices.map((n) => {
        const Icon = ICONS[n.source] ?? Bell
        const color = n.color ?? SOURCE_COLOR[n.source] ?? '#ffffff'
        const actions = n.actions.filter((a) => !a.until || a.until > now.getTime())
        return (
          <li key={n.id} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}>
              <Icon size={14} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-2">
                <span className="truncate text-[12px] font-medium text-white/90" title={n.title}>
                  {n.title}
                </span>
                {n.priority === 'high' && <span className="size-1.5 shrink-0 self-center rounded-full bg-amber-300" title="Importante" />}
              </span>
              <span className="block truncate text-[10.5px] text-white/45 tabular-nums" title={n.text}>
                {n.text}
              </span>
            </span>
            {actions.map((a) => (
              <button
                key={a.kind}
                type="button"
                onClick={() => (a.kind === 'joinCall' ? onJoinCall(a.url) : onOpenNews())}
                className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-400/25"
              >
                {a.kind === 'joinCall' && <Video size={12} />}
                {a.label}
              </button>
            ))}
            <span className="w-[64px] shrink-0 text-right text-[10.5px] text-white/35 tabular-nums">{whenLabel(n.at, now)}</span>
          </li>
        )
      })}
    </ul>
  )
}

/** Silêncio por 1 hora, no cabeçalho dos Avisos. Ligado: "até 15:40" (ou "Até eu desligar"), "Até eu desligar" e "Desligar". Vale só para o notch: os avisos do Windows continuam */
export function SilenceControl({ quiet }: { quiet: ReturnType<typeof useQuietState> }) {
  const manual = quiet.reasons.includes('manual')
  const other = !manual && quiet.reason ? REASON_LABEL[quiet.reason] : null
  const pill = 'flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition'
  const title = 'Cala o som e os avisos do notch. Os avisos do próprio Windows continuam aparecendo'
  if (!manual) {
    return (
      <>
        {other && <span className="text-[11px] text-white/45">{other}</span>}
        <button type="button" title={title} onClick={() => startManual(QUIET_HOUR_MS / 60_000)} className={`${pill} bg-white/[0.07] text-white/80 hover:bg-white/[0.14] hover:text-white`}>
          <BellOff size={12} />
          Silêncio 1 h
        </button>
      </>
    )
  }
  return (
    <>
      <span className="flex items-center gap-1 text-[11px] font-semibold text-sky-200 tabular-nums" title={title}>
        <BellOff size={12} />
        {manualLine(quiet.until)} · só o notch
      </span>
      {quiet.until !== null && (
        <button type="button" onClick={() => startManual(null)} className={`${pill} text-white/55 hover:bg-white/10 hover:text-white`}>
          Até eu desligar
        </button>
      )}
      <button type="button" onClick={stopManual} className={`${pill} bg-sky-400/15 text-sky-200 hover:bg-sky-400/25`}>
        Desligar
      </button>
    </>
  )
}

function SectionButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`h-5 rounded-full px-2.5 text-[11px] font-semibold transition ${active ? 'bg-white/[0.14] text-white' : 'text-white/45 hover:text-white/80'}`}
    >
      {children}
    </button>
  )
}
