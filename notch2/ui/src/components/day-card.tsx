import { useState, type ReactNode } from 'react'
import { Bell, CalendarDays, ChevronLeft, Gauge, Sparkles, Video } from 'lucide-react'
import type { DayContext, DayContextSources } from '../lib/day-context'
import type { SessionState } from '../lib/claude'

interface DayCardProps {
  /** o dia inteiro (todas as fontes), para desenhar */
  view: DayContext
  /** o host mandou a agenda e o módulo está ligado (senão a seção Agenda não aparece) */
  hasAgenda: boolean
  sources: DayContextSources
  onSource: (id: keyof DayContextSources, on: boolean) => void
  /** texto que vai junto com a pergunta (só as fontes ligadas) */
  text: string
}

const STATE_COLOR: Record<SessionState, string> = { working: '#F5A524', waiting: '#38BDF8', done: '#34D399' }
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

// Coluna "Hoje" da aba Chat: o que o chat sabe do dia, com a chave "incluir" de cada fonte e a prévia do texto
export function DayCard({ view, hasAgenda, sources, onSource, text }: DayCardProps) {
  const [preview, setPreview] = useState(false)
  const day = `${WEEKDAYS[view.now.getDay()]}, ${view.now.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`

  return (
    <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 px-3 py-2.5">
      <header className="flex shrink-0 items-baseline gap-1.5 px-0.5">
        {preview ? (
          <button
            type="button"
            onClick={() => setPreview(false)}
            className="-ml-1 flex h-5 items-center gap-0.5 rounded-full pr-2 pl-0.5 text-[12px] font-semibold text-white/85 transition hover:bg-white/10 hover:text-white"
          >
            <ChevronLeft size={14} />
            Vai junto
          </button>
        ) : (
          <>
            <span className="text-[12.5px] font-semibold text-white/90">Hoje</span>
            <span className="truncate text-[11px] text-white/40">{day}</span>
          </>
        )}
      </header>

      {preview ? (
        <pre className="notch-scroll min-h-0 flex-1 overflow-y-auto rounded-lg bg-black/25 px-2 py-1.5 font-sans text-[10.5px] leading-[1.45] break-words whitespace-pre-wrap text-white/70">{text}</pre>
      ) : (
        <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1.5">
          {hasAgenda && (
            <Section icon={<CalendarDays size={12} />} title="Agenda" on={sources.agenda} onToggle={() => onSource('agenda', !sources.agenda)}>
              {view.agenda && view.agenda.items.length ? (
                <>
                  {view.agenda.items.map((e, i) => (
                    <Row key={i} dim={e.past} lead={e.when === 'o dia todo' ? 'dia todo' : e.when.split('–')[0]} title={`${e.when} · ${e.title}${e.calendar ? ` · ${e.calendar}` : ''}`}>
                      {e.title}
                      {e.meeting && <Video size={10} className="ml-1 inline shrink-0 align-[-1px] text-sky-300/80" />}
                    </Row>
                  ))}
                  <More n={view.agenda.more} />
                </>
              ) : (
                <Empty>Nada na agenda hoje</Empty>
              )}
            </Section>
          )}

          <Section icon={<Bell size={12} />} title="Avisos" on={sources.notices} onToggle={() => onSource('notices', !sources.notices)}>
            {view.notices && view.notices.items.length ? (
              <>
                {view.notices.items.map((n, i) => (
                  <Row key={i} lead={n.time} title={`${n.time} · ${n.source} · ${n.title}${n.text ? `: ${n.text}` : ''}`}>
                    {n.title}
                  </Row>
                ))}
                <More n={view.notices.more} />
              </>
            ) : (
              <Empty>Nenhum aviso hoje</Empty>
            )}
          </Section>

          <Section icon={<Sparkles size={12} />} title="Claude" on={sources.sessions} onToggle={() => onSource('sessions', !sources.sessions)}>
            {view.sessions && view.sessions.items.length ? (
              <>
                {view.sessions.items.map((s, i) => (
                  <Row
                    key={i}
                    lead={<span className="inline-block size-1.5 rounded-full" style={{ background: STATE_COLOR[s.state] }} />}
                    title={`${s.project}${s.title ? ` · ${s.title}` : ''} · ${s.stateText}${s.detail ? `: ${s.detail}` : ''}`}
                  >
                    {s.title || s.project}
                    <span className="text-white/40"> · {s.stateText}</span>
                  </Row>
                ))}
                <More n={view.sessions.more} />
              </>
            ) : (
              <Empty>Nenhuma sessão aberta</Empty>
            )}
          </Section>

          <Section icon={<Gauge size={12} />} title="Uso" on={sources.usage} onToggle={() => onSource('usage', !sources.usage)}>
            {view.usage ? <Row title={view.usage}>{view.usage.replace('Uso do Claude: ', '')}</Row> : <Empty>Sem leitura de uso</Empty>}
          </Section>
        </div>
      )}

      <button
        type="button"
        onClick={() => setPreview(!preview)}
        className="flex h-6 shrink-0 items-center justify-center rounded-full bg-white/[0.06] px-2 text-[11px] font-semibold text-white/65 transition hover:bg-white/[0.12] hover:text-white"
      >
        {preview ? 'Fechar a prévia' : `Ver o que vai junto (${text.length.toLocaleString('pt-BR')} caracteres)`}
      </button>
    </section>
  )
}

// Seção com título e a chave "incluir"; desligada, o conteúdo fica apagado (continua à vista, mas não vai junto)
function Section({ icon, title, on, onToggle, children }: { icon: ReactNode; title: string; on: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <div className="flex h-[18px] items-center gap-1.5 px-0.5">
        <span className="text-white/45">{icon}</span>
        <span className="flex-1 text-[10.5px] font-semibold tracking-wide text-white/55 uppercase">{title}</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={`Incluir ${title} no chat`}
          title={on ? 'Vai junto com a pergunta (clique para tirar)' : 'Não vai junto (clique para incluir)'}
          onClick={onToggle}
          className="flex items-center gap-1 rounded-full px-1 text-[10px] text-white/40 transition hover:text-white/75"
        >
          incluir
          <span className={`relative h-3 w-[22px] shrink-0 rounded-full transition-colors ${on ? 'bg-emerald-400' : 'bg-white/15'}`}>
            <span className={`absolute top-0.5 size-2 rounded-full bg-white shadow transition-[left] ${on ? 'left-3' : 'left-0.5'}`} />
          </span>
        </button>
      </div>
      <div className={`flex flex-col transition-opacity ${on ? '' : 'opacity-35'}`}>{children}</div>
    </div>
  )
}

function Row({ lead, title, dim = false, children }: { lead?: ReactNode; title: string; dim?: boolean; children: ReactNode }) {
  return (
    <div title={title} className={`flex h-4 min-w-0 items-center gap-1.5 px-0.5 text-[11px] leading-4 ${dim ? 'text-white/40' : 'text-white/80'}`}>
      {lead !== undefined && <span className={`flex shrink-0 items-center text-[10.5px] text-white/45 tabular-nums ${typeof lead === 'string' ? 'min-w-[34px]' : 'w-1.5'}`}>{lead}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </div>
  )
}

const Empty = ({ children }: { children: ReactNode }) => <p className="px-0.5 text-[11px] leading-4 text-white/35">{children}</p>

const More = ({ n }: { n: number }) => (n ? <p className="px-0.5 text-[10.5px] leading-4 text-white/35">…e mais {n}</p> : null)
