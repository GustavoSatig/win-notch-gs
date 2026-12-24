// Contexto do dia para o chat (aba Chat): agenda de hoje, avisos de hoje, sessões do Claude Code e uso,
// montado aqui na interface (o host só tem o .ics cru e os avisos só existem no localStorage).
// Puro (só import type): roda no node --test. A coluna "Hoje" desenha o objeto; o chat manda o texto.
import type { AgendaEvent } from './agenda'
import type { Notice, NoticeSource } from './notices'
import type { ClaudeSession, SessionState } from './claude'
import type { ClaudeUsage } from './neko'

/** Fontes que vão junto (chave "incluir" de cada seção) */
export interface DayContextSources {
  agenda: boolean
  notices: boolean
  sessions: boolean
  usage: boolean
}

/** Evento como o chat precisa: sem local e sem URL (o link de reunião vira só uma marca) */
export type DayEventInput = Pick<AgendaEvent, 'title' | 'start' | 'end' | 'allDay' | 'meetingUrl' | 'calendarName'>

export interface DayContextInput {
  now: Date
  /** ocorrências da agenda (useAgenda().between); null = o host não mandou agenda ou o módulo está desligado */
  between: ((from: Date, to: Date) => DayEventInput[]) | null
  notices: Notice[]
  sessions: ClaudeSession[]
  usage: ClaudeUsage | null
}

export interface DayAgendaItem {
  /** "o dia todo" ou "09:30–10:00" */
  when: string
  title: string
  calendar: string
  meeting: boolean
  past: boolean
}

export interface DayNoticeItem {
  /** "14:05" */
  time: string
  /** origem em português */
  source: string
  title: string
  text: string
}

export interface DaySessionItem {
  project: string
  title: string
  state: SessionState
  /** estado em português */
  stateText: string
  /** o que está fazendo (trabalhando) ou o resumo (pronta) */
  detail: string
}

/** Seção com os itens que cabem e quantos ficaram de fora */
export interface DaySection<T> {
  items: T[]
  more: number
}

/** Seção null = fonte desligada ou sem dados de origem (some do texto e da coluna) */
export interface DayContext {
  now: Date
  agenda: DaySection<DayAgendaItem> | null
  notices: DaySection<DayNoticeItem> | null
  sessions: DaySection<DaySessionItem> | null
  /** "Uso do Claude: 42% da janela de 5 h" */
  usage: string | null
}

// Limites de cada seção e do texto inteiro
export const DAY_CONTEXT_MAX = 6000
const AGENDA_MAX = 12
const NOTICES_MAX = 10
const SESSIONS_MAX = 6
const TITLE_MAX = 80
const TEXT_MAX = 160
const NAME_MAX = 60

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const SOURCE_TEXT: Record<NoticeSource, string> = { meeting: 'Reunião', battery: 'Bateria', email: 'E-mail', usage: 'Uso', agent: 'Agente', work: 'Trabalho', printer: 'Impressora', vpn: 'VPN', reminder: 'Lembrete', claude: 'Claude', game: 'Jogo', script: 'Script', focus: 'Foco', news: 'Atualização do notch' }
const STATE_TEXT: Record<SessionState, string> = { working: 'trabalhando', waiting: 'esperando você', done: 'pronta' }

const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const ddmm = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** Tira caracteres de controle (vira espaço), junta espaços repetidos e corta com "…" */
export function cleanText(value: string, max = Infinity): string {
  let out = ''
  for (const ch of value ?? '') {
    const code = ch.charCodeAt(0)
    out += code < 32 || (code >= 127 && code < 160) ? ' ' : ch
  }
  out = out.replace(/\s+/g, ' ').trim()
  return out.length > max ? out.slice(0, max - 1).trimEnd() + '…' : out
}

/** Hora do evento; quem começa ontem ou termina amanhã leva o dia junto */
function eventWhen(e: DayEventInput, today: Date): string {
  if (e.allDay) return 'o dia todo'
  const start = sameDay(e.start, today) ? hhmm(e.start) : `${ddmm(e.start)} ${hhmm(e.start)}`
  if (e.end.getTime() <= e.start.getTime()) return start
  const end = sameDay(e.end, today) || (sameDay(e.end, new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)) && e.end.getHours() === 0 && e.end.getMinutes() === 0)
    ? hhmm(e.end)
    : `${ddmm(e.end)} ${hhmm(e.end)}`
  return `${start}–${end}`
}

function section<T>(list: T[], max: number): DaySection<T> {
  return { items: list.slice(0, max), more: Math.max(0, list.length - max) }
}

/** Monta o contexto do dia com as fontes ligadas */
export function buildDayContext(input: DayContextInput, sources: DayContextSources): DayContext {
  const { now } = input
  const today = startOfDay(now)
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)

  let agenda: DayContext['agenda'] = null
  if (sources.agenda && input.between) {
    const events = input.between(today, tomorrow).map((e) => ({
      when: eventWhen(e, today),
      title: cleanText(e.title, TITLE_MAX) || '(sem título)',
      calendar: cleanText(e.calendarName, NAME_MAX),
      meeting: Boolean(e.meetingUrl),
      past: !e.allDay && e.end.getTime() <= now.getTime(),
    }))
    agenda = section(events, AGENDA_MAX)
  }

  let notices: DayContext['notices'] = null
  if (sources.notices) {
    const list = input.notices
      // Avisos do trabalho ficam fora do contexto que vai para a IA; os de script também: o texto deles vem de fora do notch
      .filter((n) => n.source !== 'work' && n.source !== 'script' && n.at >= today.getTime() && n.at < tomorrow.getTime())
      .sort((a, b) => b.at - a.at)
      .map((n) => ({ time: hhmm(new Date(n.at)), source: SOURCE_TEXT[n.source] ?? 'Aviso', title: cleanText(n.title, TITLE_MAX), text: cleanText(n.text, TEXT_MAX) }))
    notices = section(list, NOTICES_MAX)
  }

  let sessions: DayContext['sessions'] = null
  if (sources.sessions) {
    const list = input.sessions.map((s) => ({
      project: cleanText(s.project, NAME_MAX),
      title: cleanText(s.topic, TITLE_MAX),
      state: s.state,
      stateText: STATE_TEXT[s.state] ?? s.state,
      detail: s.state === 'working' ? cleanText(s.activity?.text ?? '', TEXT_MAX) : s.state === 'done' ? cleanText(s.summary, TEXT_MAX) : '',
    }))
    sessions = section(list, SESSIONS_MAX)
  }

  const usage = sources.usage && input.usage ? `Uso do Claude: ${Math.round(input.usage.percent)}% da janela ${input.usage.window}` : null

  return { now, agenda, notices, sessions, usage }
}

// ---------- Texto que vai junto ----------
const agendaLine = (e: DayAgendaItem) =>
  `- ${e.when} · ${e.title}${e.calendar ? ` · ${e.calendar}` : ''}${e.meeting ? ' (com link de reunião)' : ''}${e.past ? ' (já foi)' : ''}`
const noticeLine = (n: DayNoticeItem) => `- ${n.time} · ${n.source} · ${n.title}${n.text ? `: ${n.text}` : ''}`
const sessionLine = (s: DaySessionItem) => `- ${s.project || 'sessão'}${s.title ? ` · ${s.title}` : ''} · ${s.stateText}${s.detail ? `: ${s.detail}` : ''}`

/** Linha de data: "Hoje: ter 08/12/2026, 14:05" */
export const dayLine = (now: Date) => `Hoje: ${WEEKDAYS[now.getDay()]} ${ddmm(now)}/${now.getFullYear()}, ${hhmm(now)}`

interface Block {
  title: string
  lines: string[]
  more: number
  /** texto quando a lista está vazia (null = a seção some) */
  empty: string | null
}

const blockText = (b: Block) => {
  if (!b.lines.length && !b.more) return b.empty === null ? '' : `${b.title}\n${b.empty}`
  return [b.title, ...b.lines, ...(b.more ? [`…e mais ${b.more}`] : [])].join('\n')
}

/** Texto do contexto (até max caracteres: corta o fim da maior seção, com "…e mais N") */
export function formatDayContext(ctx: DayContext, max = DAY_CONTEXT_MAX): string {
  const blocks: Block[] = []
  if (ctx.agenda) blocks.push({ title: 'Agenda de hoje:', lines: ctx.agenda.items.map(agendaLine), more: ctx.agenda.more, empty: 'Nada na agenda hoje' })
  if (ctx.notices) blocks.push({ title: 'Avisos de hoje:', lines: ctx.notices.items.map(noticeLine), more: ctx.notices.more, empty: null })
  if (ctx.sessions) blocks.push({ title: 'Sessões do Claude Code:', lines: ctx.sessions.items.map(sessionLine), more: ctx.sessions.more, empty: null })
  const head = dayLine(ctx.now)
  const join = () => [head, ...blocks.map(blockText).filter(Boolean), ...(ctx.usage ? [ctx.usage] : [])].join('\n')
  let text = join()
  while (text.length > max) {
    // tira o último item da seção mais longa que ainda tem item
    const target = blocks.filter((b) => b.lines.length).sort((a, b) => blockText(b).length - blockText(a).length)[0]
    if (!target) return text.slice(0, max)
    target.lines.pop()
    target.more++
    text = join()
  }
  return text
}

/** FNV-1a de 32 bits em hex (8 dígitos): muda quando o texto muda */
export function contextHash(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}
