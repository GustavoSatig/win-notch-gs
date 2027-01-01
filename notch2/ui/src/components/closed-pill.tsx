import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BatteryFull, BatteryLow, BatteryMedium, Cpu, Gamepad2, Gauge, Hourglass, ListOrdered, MemoryStick, Timer } from 'lucide-react'
import { Neko } from './neko'
import { SilenceChip } from './silence-chip'
import { DesktopSwitcher } from './desktop-switcher'
import { useReminderList } from '../hooks/use-reminders'
import { AgentsChip } from './agents-chip'
import { UsageChip } from './usage-chip'
import { PrivacyChip } from './privacy-chip'
import { MicChip } from './mic-chip'
import { ScreenViewChip } from './screen-view-chip'
import { MediaArt, MediaBars } from './media-parts'
import { KeyboardLayout, NoticesBell, StatusIcons } from './status-icons'
import { FileDropHint } from './file-drop-hint'
import { useClock } from '../hooks/use-clock'
import { batteryChip } from '../lib/closed-battery'
import { closedClockSeconds } from '../lib/closed-clock'
import { dockDate, type DockStatus } from '../lib/dock'
import { isChipId, type ChipId, type ItemId } from '../lib/surface-items'
import { trackSeed } from '../lib/media-look'
import { limitChipText, limitPlace } from '../lib/closed-limit'
import { MOODS, type Mood } from '../lib/moods'
import { NEKO_NAME, type NekoLook } from '../lib/neko'
import type { ClaudeLimit } from '../lib/claude'
import type { MediaSession } from '../lib/media'
import type { SessionAgents } from '../lib/agents'
import type { UsageSource } from '../lib/usage'
import type { ClosedItems, MiniPower, MiniSystem } from '../lib/settings'
import { countdownText, type FocusState } from '../lib/focus-cycle'
import { nearestTimer, type Reminder } from '../lib/reminders'
import type { PanelTarget } from '../lib/shell'

/** Um item da superfície na ordem dela, ligado ou não (lib/surface-items.ts: itemStates, já sem a bateria quando o status está no mesmo lugar) */
export interface ItemSlot {
  id: ItemId
  on: boolean
}


/** Um chip pelo id (nada quando o id não é chip ou não tem o que mostrar) */
export function ChipNode({ id, ...chips }: ClosedChipsProps & { id: ChipId }) {
  return <>{chipNodes(chips)[id] ?? null}</>
}

/** Chips do notch fechado (tudo menos o mascote e a hora): o notch do topo e o dock usam os mesmos */
export interface ClosedChipsProps {
  /** os itens da superfície, na ordem e com o estado (quem desenha percorre isto; os chips ligados são os mesmos de `items`) */
  slots: readonly ItemSlot[]
  items: ClosedItems
  limit: ClaudeLimit | null
  limitLabel: string
  playing?: MediaSession
  images: ReadonlyMap<string, string>
  system: MiniSystem | null
  /** bateria (o chip só aparece fora da tomada; sem bateria o host não manda) */
  power: MiniPower | null
  /** FPS ao vivo (Modo Jogo, jogo em janela) */
  fps: number | null
  queueCount: number
  /** uso da IA (janelas de 5 h e da semana) */
  usage: UsageSource[]
  /** subagentes do Claude por sessão */
  agents: SessionAgents[]
  /** o foco ou a pausa de agora */
  focus: FocusState | null
  /** notch fechado no modo dock (altura de 40) */
  docked?: boolean
  /** com ele cada chip vira botão e abre o seu destino no painel (agentes, fila, CPU/RAM, uso, limite e música; foco e FPS não) */
  onOpen?: (target: PanelTarget) => void
  /** reabre o cartão do chip "Tela vista" (o celular está vendo a tela); sem ele o chip não é clicável */
  onScreenView?: () => void
}

interface ClosedPillProps extends ClosedChipsProps {
  mood: Mood
  /** acessórios e sombras do Neko */
  look: NekoLook
  /** o que o Neko está mostrando, para a dica (ex.: "2 sessões trabalhando · com música") */
  nekoHint: string
  game: boolean
  /** largura (px) do conteúdo: o notch fechado fica do tamanho exato do que mostra */
  onWidth: (width: number) => void
  /** "Painel: clicar": chips e hora viram botões; no "passar" parar o mouse já abre o painel e o arrasto pelos chips continua */
  clickable?: boolean
  /** rede, som, bateria e teclado (o item "Rede, som, bateria e teclado"; vem do host junto com o dock); null = ainda sem leitura */
  status: DockStatus | null
  /** avisos do notch ainda não vistos (ponto âmbar no sino) */
  unread: number
  /** o status e o sino abrem a aba Note e os Avisos (sempre botões, nos dois modos de abrir o painel) */
  onOpenPart: (target: PanelTarget) => void
  /** a roda do mouse no notch inteiro já muda o volume: os ícones de status não tratam a roda por conta própria */
  wheelVolume?: boolean
  /** prévia dos Ajustes (components/surface-preview.tsx): sem os fixos nem o realce de arquivo arrastado */
  preview?: boolean
  /** controle das áreas de trabalho no notch fechado: 'full' = número e setas (painel abre por clique), 'number' = só o número (o painel abre ao passar o mouse e cobriria o clique), 'off' = nada. Padrão: 'off' */
  desktops?: 'off' | 'number' | 'full'
}

// Notch fechado: o que os Ajustes mandam aparecer, na ordem deles (lib/surface-items.ts). Os fixos (privacidade, microfone, tela vista e as contagens do foco e do timer)
// ficam onde sempre ficaram: depois do Neko e depois do FPS. A capa e as barrinhas da música ficam junto do Neko quando ele aparece
export function ClosedPill({ mood, look, nekoHint, game, onWidth, clickable = false, onOpen, status, unread, onOpenPart, wheelVolume = false, preview = false, desktops = 'off', ...rest }: ClosedPillProps) {
  const open = clickable ? onOpen : undefined
  const chips = { ...rest, onOpen: open }
  const contentRef = useRef<HTMLDivElement>(null)

  // Mede o conteúdo sempre que ele muda de tamanho (chip aparece, música começa...)
  useLayoutEffect(() => {
    const el = contentRef.current
    if (!el) return
    const observer = new ResizeObserver(() => onWidth(el.offsetWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [onWidth])

  const nodes = chipNodes(chips)
  const nekoOn = chips.slots.some((slot) => slot.id === 'neko' && slot.on)
  const mediaBesideNeko = !game && nekoOn
  const parts: ReactNode[] = []
  for (const { id, on } of chips.slots) {
    if (id === 'neko') {
      if (game) {
        parts.push(
          <span key="neko" className="grid size-6 place-items-center text-emerald-400" title="Modo Jogo ativo">
            <Gamepad2 size={18} />
          </span>,
        )
      } else if (on) {
        parts.push(<Neko key="neko" mood={mood} look={look} size={24} animated={false} lively={!preview} title={[NEKO_NAME, MOODS[mood].label, nekoHint].filter(Boolean).join(' · ')} />)
      }
      if (mediaBesideNeko) parts.push(<ClosedMedia key="media" items={chips.items} playing={chips.playing} images={chips.images} onOpen={open} />)
      if (!preview) parts.push(<FixedChips key="fixed" onScreenView={chips.onScreenView} />)
      if (!preview && desktops !== 'off') parts.push(<DesktopSwitcher key="desktops" arrows={desktops === 'full'} />)
    } else if (id === 'fps') {
      parts.push(<Fragment key="fps">{on && nodes.fps}</Fragment>)
      if (chips.focus && !preview) parts.push(<FocusCountdown key="focus" focus={chips.focus} />)
      if (!preview) parts.push(<TimerCountdown key="timer" />)
      if (!preview) parts.push(<SilenceChip key="silence" onOpen={() => onOpenPart('notices')} />)
    } else if (!on) {
      continue
    } else if (id === 'media') {
      if (!mediaBesideNeko) parts.push(<Fragment key="media">{nodes.media}</Fragment>)
    } else if (isChipId(id)) {
      parts.push(<Fragment key={id}>{nodes[id]}</Fragment>)
    } else if (id === 'time') {
      parts.push(<ClosedClock key="time" seconds={closedClockSeconds(chips.items.seconds, game, preview ? null : chips.power)} onOpen={open} />)
    } else if (id === 'date') {
      parts.push(<ClosedDate key="date" onOpen={open} />)
    } else if (id === 'status') {
      if (status) {
        parts.push(
          <div key="status" className="flex items-center gap-0.5">
            <StatusIcons status={status} onClick={() => onOpenPart('device')} compact ownWheel={!wheelVolume} />
            {status.kb && <KeyboardLayout kb={status.kb} compact />}
          </div>,
        )
      }
    } else if (id === 'bell') {
      parts.push(<NoticesBell key="bell" unread={unread} onClick={() => onOpenPart('notices')} compact />)
    }
  }

  return (
    <div data-file-drop className="relative flex h-full items-center justify-center">
      {!preview && <FileDropHint />}
      <div ref={contentRef} className="flex w-max items-center gap-2.5 px-3.5">
        {parts}
      </div>
    </div>
  )
}

// Os fixos do repouso: chips de privacidade, de microfone e de "Tela vista" (cada um só aparece quando tem o que mostrar). Não se escondem e não mudam de lugar
export function FixedChips({ onScreenView }: { onScreenView?: () => void }) {
  return (
    <>
      <PrivacyChip />
      <MicChip />
      <ScreenViewChip onOpen={onScreenView} />
    </>
  )
}

// Os chips ligados, um nó por id (cada um só aparece quando tem o que mostrar). Com onOpen cada um vira botão para o seu destino
// (seção 5 de docs/refatoracao-modos-notch-dock.md); foco e FPS não têm clique. O limite tem um lugar só: dentro do chip de uso;
// o chip "Limite" separado só aparece com o de uso escondido. A música sai daqui só quando o Neko a leva junto (ClosedPill)
function chipNodes({ items, limit, limitLabel, playing, images, system, power, fps, queueCount, usage, agents, docked, onOpen }: ClosedChipsProps): Partial<Record<ChipId, ReactNode>> {
  const place = limitPlace(Boolean(limit), items.limit, items.usage)
  const limitTitle = limit?.detail || 'Limite de uso do Claude acabou'
  const battery = items.battery ? batteryChip(power) : null
  const BatteryIcon = battery?.level === 'low' ? BatteryLow : battery?.level === 'medium' ? BatteryMedium : BatteryFull
  const out: Partial<Record<ChipId, ReactNode>> = {}
  if (items.agents) {
    out.agents = (
      <ChipButton target="agents" label="Subagentes: ver os agentes" onOpen={onOpen}>
        <AgentsChip groups={agents} />
      </ChipButton>
    )
  }
  if (items.fps && fps !== null) {
    out.fps = (
      <span className="flex items-center gap-1 text-[11.5px] font-semibold text-emerald-300 tabular-nums" title="FPS do jogo">
        <Gauge size={12} className="text-emerald-300/60" />
        {fps}
      </span>
    )
  }
  if (items.queue && queueCount > 0) {
    out.queue = (
      <ChipButton target="queue" label="Fila: abrir a aba Fila" onOpen={onOpen}>
        <span className="flex items-center gap-1 text-[11px] font-semibold text-white/70 tabular-nums" title="Prompts na fila">
          <ListOrdered size={12} className="text-white/40" />
          {queueCount}
        </span>
      </ChipButton>
    )
  }
  if (items.system && system) {
    out.system = (
      <ChipButton target="background" label="CPU e RAM: abrir Controle › Segundo plano" onOpen={onOpen}>
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white/70 tabular-nums" title="CPU e RAM em uso">
          <span className="flex items-center gap-0.5">
            <Cpu size={11} className="text-white/40" />
            {system.cpu}%
          </span>
          <span className="flex items-center gap-0.5">
            <MemoryStick size={11} className="text-white/40" />
            {system.ram}%
          </span>
        </span>
      </ChipButton>
    )
  }
  if (battery) {
    out.battery = (
      <ChipButton target="device" label="Bateria: abrir a aba Note" onOpen={onOpen}>
        <span
          className={`flex items-center gap-1 text-[11px] font-semibold tabular-nums ${battery.low ? 'rounded-full bg-red-400/15 px-1.5 py-0.5 text-red-300' : 'text-white/70'}`}
          title={battery.title}
        >
          <BatteryIcon size={12} className={battery.low ? undefined : 'text-white/40'} />
          {battery.text}
        </span>
      </ChipButton>
    )
  }
  if (items.usage) {
    out.usage = (
      <UsageChip
        variant="pill"
        sources={usage}
        docked={docked}
        limit={place === 'chip' ? { text: limitChipText(limitLabel), title: limitTitle } : undefined}
        onClick={onOpen ? () => onOpen(place === 'chip' ? 'now' : { settings: 'usage' }) : undefined}
      />
    )
  }
  if (place === 'separate') {
    out.limit = (
      <ChipButton target="now" label="Limite do Claude: abrir a aba Agora" onOpen={onOpen}>
        <span className="flex items-center gap-1 rounded-full bg-red-400/15 px-1.5 py-[3px] text-[11px] font-semibold text-red-300 tabular-nums" title={limitTitle}>
          <Hourglass size={11} />
          {limitLabel}
        </span>
      </ChipButton>
    )
  }
  if (items.media) out.media = <ClosedMedia items={items} playing={playing} images={images} onOpen={onOpen} />
  return out
}

// Capa de 20 px e 4 barrinhas (uma animação de 0,9 s ao começar, ao trocar de faixa e ao passar o mouse; depois paradas). Clicar abre a tela Música
function ClosedMedia({ items, playing, images, onOpen }: { items: ClosedItems; playing?: MediaSession; images: ReadonlyMap<string, string>; onOpen?: (target: PanelTarget) => void }) {
  const [hovered, setHovered] = useState(0)
  if (!items.media || !playing) return null
  const seed = trackSeed(playing.title, playing.artist)
  return (
    <ChipButton target="media" label="Música: abrir a tela Música" title={[playing.title, playing.artist].filter(Boolean).join(' · ')} onOpen={onOpen}>
      <span className="flex items-center gap-1.5" onMouseEnter={() => setHovered((n) => n + 1)}>
        <MediaArt media={playing} images={images} size={20} radius={6} />
        <MediaBars seed={seed} run={seed + hovered} />
      </span>
    </ChipButton>
  )
}

// Chip clicável: sem onOpen devolve o chip como está; com ele, um botão do mesmo tamanho (a margem negativa compensa o realce).
// Chip que não desenha nada (ex.: agentes sem agente) deixa o botão vazio, e o empty:hidden o tira do lugar
function ChipButton({ target, label, title, onOpen, children }: { target: PanelTarget; label: string; title?: string; onOpen?: (target: PanelTarget) => void; children: ReactNode }) {
  if (!onOpen) return children
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      onClick={() => onOpen(target)}
      className="-m-1 flex items-center rounded-lg p-1 transition hover:bg-white/10 active:scale-95 empty:hidden"
    >
      {children}
    </button>
  )
}

// Relógio do notch fechado; com segundos só ele redesenha a cada segundo (o resto do notch não)
// Largura estável (dígitos tabulares) e contido (layout/paint/style): trocar o texto não refaz o resto do notch
// Com onOpen ("Painel: clicar") vira botão que abre a Agenda, com a data por extenso na dica
function ClosedClock({ seconds, onOpen }: { seconds: boolean; onOpen?: (target: PanelTarget) => void }) {
  const now = useClock(seconds ? 1000 : 60_000)
  const text = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: seconds ? '2-digit' : undefined })
  const clock = (
    <span data-closed-clock className="inline-block whitespace-nowrap text-[13px] font-semibold tracking-wide text-white/90 tabular-nums [contain:layout_paint_style]">
      {text}
    </span>
  )
  if (!onOpen) return clock
  return (
    <button
      type="button"
      title={now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      aria-label="Abrir a Agenda"
      onClick={() => onOpen('calendar')}
      className="-m-1 flex items-center rounded-lg p-1 transition hover:bg-white/10 active:scale-95"
    >
      {clock}
    </button>
  )
}

// Data do notch fechado ("qui 04/12"); só redesenha a cada minuto. Com onOpen ("Painel: clicar") vira botão que abre a Agenda
function ClosedDate({ onOpen }: { onOpen?: (target: PanelTarget) => void }) {
  const now = useClock(60_000)
  const date = (
    <span data-closed-date className="inline-block whitespace-nowrap text-[11.5px] font-medium text-white/55 tabular-nums [contain:layout_paint_style]">
      {dockDate(now)}
    </span>
  )
  if (!onOpen) return date
  return (
    <button
      type="button"
      title={now.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
      aria-label="Abrir a Agenda"
      onClick={() => onOpen('calendar')}
      className="-m-1 flex items-center rounded-lg p-1 transition hover:bg-white/10 active:scale-95"
    >
      {date}
    </button>
  )
}

// Tempo restante do foco (âmbar) ou da pausa (verde); só ele redesenha a cada segundo
export function FocusCountdown({ focus }: { focus: FocusState }) {
  const now = useClock(1000)
  const pause = focus.phase === 'break'
  // o relógio pode ser até 1 s mais velho que o começo da fase: sem o teto apareceria "5:01"
  const text = countdownText(Math.min(focus.end - now.getTime(), focus.end - focus.start))
  return (
    <span data-focus-chip={focus.phase} className={`flex items-center gap-1 text-[11.5px] font-semibold tabular-nums ${pause ? 'text-emerald-300' : 'text-amber-300'}`} title={pause ? `Pausa de ${focus.breakMinutes} min` : `Foco de ${focus.minutes} min`}>
      <Timer size={12} className={pause ? 'text-emerald-300/70' : 'text-amber-300/70'} />
      {text}
    </span>
  )
}

// Tempo restante do timer mais próximo ("> timer 10m macarrão"). Sem timer não há relógio de segundo. O texto do timer não aparece (a tela pode estar compartilhada)
export function TimerCountdown() {
  const list = useReminderList()
  return list.some((r) => r.timer) ? <NearestTimer list={list} /> : null
}

function NearestTimer({ list }: { list: Reminder[] }) {
  const now = useClock(1000).getTime()
  const next = nearestTimer(list, now)
  if (!next?.timer) return null
  return (
    <span data-timer-chip className="flex items-center gap-1 text-[11.5px] font-semibold text-sky-300 tabular-nums" title={`Timer de ${next.timer.minutes} min`}>
      <Hourglass size={12} className="text-sky-300/70" />
      {countdownText(Math.min(next.at - now, next.timer.minutes * 60_000))}
    </span>
  )
}
