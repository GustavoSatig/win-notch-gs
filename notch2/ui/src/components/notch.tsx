import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Power } from 'lucide-react'
import { ClaudeCard } from './claude-card'
import { ClockCard, MascotCard } from './side-cards'
import { MediaCard } from './media-card'
import { ClosedPill } from './closed-pill'
import { SettingsView } from './settings-view'
import type { DeviceActions } from './device-panel'
import { NoteTab } from './note-tab'
import { DonePeek, PermissionPeek, QuestionPeek } from './peeks'
import { QuickMenu } from './quick-menu'
import type { PermissionDecision } from './permission-actions'
import { MOODS } from '../lib/moods'
import { formatLimitUntil, moodFor, questionPeekHeight, type PermissionRequest, type QuestionAnswers } from '../lib/claude'
import { onHostMessage, send } from '../lib/bridge'
import { useClock } from '../hooks/use-clock'
import { useClaude } from '../hooks/use-claude'
import { useNow } from '../hooks/use-now'
import { useMedia } from '../hooks/use-media'
import { useDevice } from '../hooks/use-device'
import { useGameMode } from '../hooks/use-game'
import { useMiniSystem, useNotchSettings } from '../hooks/use-notch-settings'
import { closedWidth } from '../lib/settings'
import type { MediaAction } from '../lib/media'

// Modos do notch: escondido (exibição dinâmica) | fechado | pedido de permissão | pergunta do Claude | aviso de "terminou" |
// menu do botão direito | painel aberto
type Mode = 'hidden' | 'closed' | 'permission' | 'question' | 'done' | 'menu' | 'open'
// Abas do painel aberto: Agora (Claude, mídia, relógio) | Note (controles e sistema)
type Tab = 'now' | 'device'
const TABS: { id: Tab; label: string }[] = [
  { id: 'now', label: 'Agora' },
  { id: 'device', label: 'Note' },
]

// Tamanhos em px de CSS (o host converte para pixels físicos com a escala de DPI)
const SIZES: Record<Mode, { w: number; h: number; r: number }> = {
  hidden: { w: 84, h: 6, r: 3 }, // tracinho no topo (exibição dinâmica, nada acontecendo)
  closed: { w: 148, h: 34, r: 15 },
  permission: { w: 660, h: 62, r: 24 },
  question: { w: 680, h: 140, r: 26 }, // altura real vem de questionPeekHeight
  done: { w: 460, h: 54, r: 22 },
  menu: { w: 610, h: 54, r: 22 },
  open: { w: 760, h: 310, r: 30 },
}
const SHOULDER = 10 // curva invertida que "derrete" o notch na borda de cima da tela
const GLOW_MARGIN = 30 // espaço do brilho em volta: entra na área clicável da janela
const OPEN_DELAY_MS = 140
const CLOSE_DELAY_MS = 320
const DONE_PEEK_MS = 7000

const spring = {
  type: 'spring',
  stiffness: 420,
  damping: 36,
  mass: 0.9,
} as const

// Avisa o host qual retângulo da janela é do notch: fora dele os cliques atravessam
function reportBounds(w: number, h: number) {
  const fullW = w + 2 * (SHOULDER + GLOW_MARGIN)
  send({
    type: 'bounds',
    x: Math.round((window.innerWidth - fullW) / 2),
    y: 0,
    w: Math.round(fullW),
    h: Math.round(h + GLOW_MARGIN),
  })
}

export function Notch() {
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('now')
  const [donePeek, setDonePeek] = useState<string | null>(null)
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set())
  const openTimer = useRef<number | undefined>(undefined)
  const closeTimer = useRef<number | undefined>(undefined)
  const doneTimer = useRef<number | undefined>(undefined)
  const lastSize = useRef(SIZES.closed)

  const showDone = useCallback((sessionId: string) => {
    window.clearTimeout(doneTimer.current)
    setDonePeek(sessionId)
    doneTimer.current = window.setTimeout(() => setDonePeek(null), DONE_PEEK_MS)
  }, [])

  // Fecha painel, menu e Ajustes juntos
  const closePanel = useCallback(() => {
    setOpen(false)
    setMenu(false)
    setSettingsOpen(false)
  }, [])

  const { sessions, requests: allRequests, limit, tick } = useClaude(showDone)
  const requests = allRequests.filter((r) => !answered.has(r.id))
  const doneSession = donePeek ? sessions.find((s) => s.id === donePeek && s.state === 'done') : undefined
  const mood = moodFor(sessions, requests, tick, limit)
  const limitLabel = limit ? formatLimitUntil(limit, tick) || 'limite' : ''
  const clock = useClock()
  const { sessions: media, images } = useMedia()
  const playing = media.find((m) => m.playing)
  const liveNow = useNow(1000, open && (sessions.some((s) => s.state === 'working') || Boolean(playing)))
  const now = Math.max(liveNow, tick)
  const { controls, system, patch } = useDevice(open && tab === 'device')
  const game = useGameMode()
  const { settings, save: saveSettings } = useNotchSettings()
  const miniSystem = useMiniSystem()

  // Modo Jogo: nenhum aviso aparece sozinho (o hook manda os pedidos para o terminal)
  const asking = requests[0]?.questions
  // Pedido/pergunta do Claude tem prioridade sobre o menu (dá para responder sem fechar nada)
  // Exibição dinâmica: sem nada acontecendo (Claude parado, sem limite, fora do Modo Jogo) o notch vira um tracinho
  const busy = game || Boolean(limit) || sessions.some((s) => s.state === 'working' || s.state === 'waiting')
  const idleMode: Mode = settings.display === 'dynamic' && !busy ? 'hidden' : 'closed'
  const mode: Mode =
    menu && !requests.length ? 'menu' : open ? 'open' : !game && requests.length ? (asking ? 'question' : 'permission') : !game && doneSession ? 'done' : idleMode
  const closedW = closedWidth(settings.closed, {
    mascot: game || settings.closed.mascot,
    media: settings.closed.media && Boolean(playing),
    limitLabel: settings.closed.limit ? limitLabel : '',
    system: settings.closed.system && Boolean(miniSystem),
  })
  const questionH = asking ? questionPeekHeight(asking) : 0
  const size = useMemo(() => {
    if (mode === 'closed') return { ...SIZES.closed, w: closedW }
    if (mode === 'question') return { ...SIZES.question, h: questionH }
    return SIZES[mode]
  }, [mode, closedW, questionH])

  useEffect(() => {
    send({ type: 'ready' })
    reportBounds(SIZES.closed.w, SIZES.closed.h)
  }, [])

  // Área clicável: cresce antes da animação; encolhe no fim (onAnimationComplete)
  useEffect(() => {
    const prev = lastSize.current
    reportBounds(Math.max(prev.w, size.w), Math.max(prev.h, size.h))
    lastSize.current = size
  }, [size])

  // Tamanho (P/M/G) mudou: o host trocou o zoom; manda a área clicável de novo
  useEffect(() => {
    reportBounds(lastSize.current.w, lastSize.current.h)
  }, [settings.size])

  // Host ajusta a memória do WebView2 (economia com o notch fechado)
  useEffect(() => {
    send({ type: 'panel', open })
  }, [open])

  // Host avisa que o cursor saiu (o WebView2 às vezes perde o pointerleave quando o mouse sai rápido)
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type !== 'pointer' || message.inside) return
        window.clearTimeout(openTimer.current)
        window.clearTimeout(closeTimer.current)
        closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
      }),
    [closePanel],
  )

  // Esc recolhe o notch (e fecha o menu)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [closePanel])

  const openPanel = useCallback(() => {
    window.clearTimeout(closeTimer.current)
    setDonePeek(null)
    setMenu(false)
    setOpen(true)
  }, [])
  // Aberto por um aviso do Claude (permissão / terminou): vai direto para a aba Agora
  const openNow = useCallback(() => {
    setTab('now')
    openPanel()
  }, [openPanel])

  const handleEnter = () => {
    window.clearTimeout(closeTimer.current)
    // Com pedido de permissão ou pergunta na tela, passar o mouse não abre o painel (dá para clicar nos botões)
    if (mode === 'permission' || mode === 'question' || mode === 'menu') return
    openTimer.current = window.setTimeout(openPanel, OPEN_DELAY_MS)
  }
  const handleLeave = () => {
    window.clearTimeout(openTimer.current)
    closeTimer.current = window.setTimeout(closePanel, CLOSE_DELAY_MS)
  }

  const decide = useCallback((request: PermissionRequest, decision: PermissionDecision) => {
    send({ type: 'permission', id: request.id, decision })
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])
  const answer = useCallback((request: PermissionRequest, answers: QuestionAnswers) => {
    send({ type: 'permission', id: request.id, decision: 'responder', answers })
    setAnswered((prev) => new Set(prev).add(request.id))
  }, [])

  const focusProject = useCallback((project: string) => send({ type: 'focus', project }), [])
  const mediaAction = useCallback((id: string, action: MediaAction) => send({ type: 'media', id, action }), [])
  const focusMedia = useCallback((id: string) => send({ type: 'mediaFocus', id }), [])
  const deviceActions = useMemo<DeviceActions>(
    () => ({
      brightness: (value) => send({ type: 'brightness', value }),
      volume: (value) => send({ type: 'volume', value }),
      mute: (on) => {
        patch({ muted: on })
        send({ type: 'mute', on })
      },
      radio: (kind, on) => {
        send({ type: 'radio', kind, on })
      },
      gameMode: (on) => send({ type: 'gameMode', on }),
      avell: (mode) => send({ type: 'avell', mode }),
      launch: (target) => send({ type: 'launch', target }),
    }),
    [patch],
  )

  const time = clock.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  })

  return (
    <div
      className="fixed top-0 left-1/2 -translate-x-1/2 select-none"
      style={{ paddingInline: SHOULDER }}
      onPointerEnter={handleEnter}
      onPointerLeave={handleLeave}
      onContextMenu={(event) => {
        // Botão direito: menu rápido (não fecha mais o notch direto)
        event.preventDefault()
        window.clearTimeout(openTimer.current)
        window.clearTimeout(closeTimer.current)
        setOpen(false)
        setSettingsOpen(false)
        setMenu((m) => !m)
      }}
    >
      <motion.div
        className="notch relative"
        data-open={open}
        data-hidden={mode === 'hidden'}
        style={{ '--mood': MOODS[mood].color } as CSSProperties}
        initial={false}
        animate={{
          width: size.w,
          height: size.h,
          borderBottomLeftRadius: size.r,
          borderBottomRightRadius: size.r,
        }}
        transition={spring}
        onAnimationComplete={() => reportBounds(lastSize.current.w, lastSize.current.h)}
      >
        <div className="notch-glow" />
        <div className="notch-shoulder notch-shoulder-left" style={{ width: SHOULDER, height: SHOULDER, left: -SHOULDER }} />
        <div className="notch-shoulder notch-shoulder-right" style={{ width: SHOULDER, height: SHOULDER, right: -SHOULDER }} />
        <div className="notch-surface" />
        <div className="notch-border" />

        <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div
              key={mode}
              className="absolute inset-0"
              initial={{ opacity: 0, filter: 'blur(6px)', scale: 0.97 }}
              animate={{ opacity: 1, filter: 'blur(0px)', scale: 1 }}
              exit={{ opacity: 0, filter: 'blur(6px)', scale: 0.97 }}
              transition={{
                duration: mode === 'closed' ? 0.16 : 0.22,
                ease: 'easeOut',
              }}
            >
              {mode === 'closed' && (
                <ClosedPill
                  items={settings.closed}
                  mood={mood}
                  game={game}
                  time={time}
                  limit={limit}
                  limitLabel={limitLabel}
                  playing={playing}
                  images={images}
                  system={miniSystem}
                />
              )}
              {mode === 'permission' && <PermissionPeek request={requests[0]} onDecide={(d) => decide(requests[0], d)} onOpen={openNow} />}
              {mode === 'question' && (
                <QuestionPeek key={requests[0].id} request={requests[0]} onAnswer={(a) => answer(requests[0], a)} onTerminal={() => decide(requests[0], 'terminal')} />
              )}
              {mode === 'menu' && (
                <QuickMenu
                  game={game}
                  onGame={() => {
                    setMenu(false)
                    send({ type: 'gameMode', on: !game })
                  }}
                  onNote={() => {
                    setTab('device')
                    openPanel()
                  }}
                  onSettings={() => {
                    setSettingsOpen(true)
                    openPanel()
                  }}
                  onReload={() => window.location.reload()}
                  onQuit={() => send({ type: 'quit' })}
                />
              )}
              {mode === 'done' && doneSession && <DonePeek session={doneSession} onOpen={openNow} />}
              {mode === 'open' && (
                <div className="flex h-full flex-col px-5 pt-3 pb-4">
                  <header className="mb-3 flex items-center justify-between">
                    <nav className="flex gap-1 rounded-full bg-white/[0.05] p-0.5">
                      {TABS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setTab(t.id)
                            setSettingsOpen(false)
                          }}
                          className={`h-6 rounded-full px-3 text-[12px] font-semibold transition ${
                            tab === t.id && !settingsOpen ? 'bg-white/[0.14] text-white' : 'text-white/45 hover:text-white/80'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </nav>
                    <button
                      type="button"
                      title="Fechar o notch"
                      onClick={() => send({ type: 'quit' })}
                      className="grid size-7 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white"
                    >
                      <Power size={15} />
                    </button>
                  </header>
                  {settingsOpen ? (
                    <SettingsView settings={settings} onChange={saveSettings} onBack={() => setSettingsOpen(false)} />
                  ) : tab === 'device' ? (
                    <NoteTab controls={controls} system={system} actions={deviceActions} images={images} />
                  ) : (
                    <div className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] gap-3">
                      <ClaudeCard sessions={sessions} requests={requests} now={now} onDecide={decide} onAnswer={answer} onFocus={focusProject} limit={limit} />
                      <div className="flex min-h-0 min-w-0 flex-col gap-3">
                        <div className="grid min-h-0 flex-1">
                          <MediaCard sessions={media} images={images} now={now} onAction={mediaAction} onFocus={focusMedia} />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <ClockCard now={clock} />
                          <MascotCard mood={mood} />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  )
}
