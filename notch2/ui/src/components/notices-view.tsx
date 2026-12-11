import { useEffect } from 'react'
import { BatteryLow, Bell, Briefcase, CalendarClock, ChevronLeft, Gauge, Mail, Printer, Trash2, Video, Workflow } from 'lucide-react'
import { clearNotices, markNoticesSeen, type Notice, type NoticeSource } from '../lib/notices'

interface NoticesViewProps {
  notices: Notice[]
  now: Date
  onJoinCall: (url: string) => void
  onBack: () => void
}

const ICONS: Record<NoticeSource, typeof Bell> = { meeting: CalendarClock, battery: BatteryLow, email: Mail, usage: Gauge, agent: Workflow, work: Briefcase, printer: Printer }
const SOURCE_COLOR: Record<NoticeSource, string> = { meeting: '#7DD3FC', battery: '#FDA4AF', email: '#C4B5FD', usage: '#FCD34D', agent: '#A78BFA', work: '#93C5FD', printer: '#FDBA74' }

// "agora", "há 5 min", "há 2 h", "ontem 14:30", "02/12 14:30"
function whenLabel(at: number, now: Date) {
  const minutes = Math.round((now.getTime() - at) / 60_000)
  if (minutes < 1) return 'agora'
  if (minutes < 60) return `há ${minutes} min`
  if (minutes < 6 * 60) return `há ${Math.round(minutes / 60)} h`
  const d = new Date(at)
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
  if (d.toDateString() === now.toDateString()) return time
  if (d.toDateString() === yesterday.toDateString()) return `ontem ${time}`
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${time}`
}

// Central de avisos: os últimos avisos do notch (reuniões, bateria, uso da IA, subagentes), do mais novo para o mais velho
export function NoticesView({ notices, now, onJoinCall, onBack }: NoticesViewProps) {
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
        <span className="text-[11.5px] text-white/40">últimos {notices.length || ''}</span>
        <span className="flex-1" />
        {notices.length > 0 && (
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
        {notices.length === 0 ? (
          <div className="grid flex-1 place-items-center px-6 text-center text-[11.5px] leading-snug text-white/40">
            Nenhum aviso por enquanto. Reuniões, bateria baixa, uso da IA e subagentes aparecem aqui.
          </div>
        ) : (
          <ul className="notch-scroll -mr-1.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-1.5">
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
                      onClick={() => onJoinCall(a.url)}
                      className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-400/25"
                    >
                      <Video size={12} />
                      {a.label}
                    </button>
                  ))}
                  <span className="w-[64px] shrink-0 text-right text-[10.5px] text-white/35 tabular-nums">{whenLabel(n.at, now)}</span>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
