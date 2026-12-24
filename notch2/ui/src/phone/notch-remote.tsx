import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { AgentsTab } from '../components/agents-tab'
import { SessionStrip } from '../components/session-strip'
import { sessionOverview } from '../lib/session-overview'
import { ClaudeCard } from '../components/claude-card'
import { MediaCard } from '../components/media-card'
import { QueueTab } from '../components/queue-tab'
import { ClockCard, MascotCard } from '../components/side-cards'
import type { DeviceActions } from '../components/device-panel'
import { NoteTab } from '../components/note-tab'
import type { PermissionDecision } from '../components/permission-actions'
import { useAccessories } from '../hooks/use-accessories'
import { useAgents } from '../hooks/use-agents'
import { CapabilitiesContext, useCapabilities } from '../hooks/use-capabilities'
import { useClaude } from '../hooks/use-claude'
import { useClock } from '../hooks/use-clock'
import { useDevice } from '../hooks/use-device'
import { useDeviceActions } from '../hooks/use-device-actions'
import { useGameMode } from '../hooks/use-game'
import { useMedia } from '../hooks/use-media'
import { ModulesContext, useActiveModules, useModule } from '../hooks/use-modules'
import { useNotchSettings } from '../hooks/use-notch-settings'
import { useNow } from '../hooks/use-now'
import { usePrinter } from '../hooks/use-printer'
import { useQueue } from '../hooks/use-queue'
import { RemoteContext } from '../hooks/use-remote'
import { useUsage } from '../hooks/use-usage'
import { installTransport, send } from '../lib/bridge'
import { moodFor, type PermissionRequest, type QuestionAnswers } from '../lib/claude'
import { describeLook, claudeUsage, isNearLimit, nekoLook } from '../lib/neko'
import { remoteCapabilities } from '../lib/remote'
import { agentsSummary } from '../lib/today'
import { createMirrorTransport, type MirrorStatus } from './mirror-transport'
import { PROBLEM_TEXT } from './mirror-core'
import { ConfirmStep } from './confirm-sheet'
import { answerRequest, type NoteTarget } from './phone-api'
import { answersToIndexes } from './phone-logic'
import { RemoteScreen, ViewButtons, type AgoraView } from './remote-views'
import { RemoteSettings, ThinRow } from './remote-settings'

// O notch do PC dentro do app do celular (abas Agora e Controle, com "Notch inteiro no celular" ligado no PC): os MESMOS hooks e cartões do notch,
// alimentados pelo transporte `relay` (long-poll da ponte) em vez do WebView2. Não roda janela, hover, bounds, dock nem menus.
// Pedido do Claude continua por POST /api/claude/answer (o relay recusa `permission`). Contrato: docs/planos/celular-notch-inteiro.md.

const NO_OP = () => {}

/** Abas do app que mostram o notch espelhado: Agora (cartões), Controle (a aba Note do notch) e Ajustes (o bloco "Notch do PC") */
export type RemoteTab = 'now' | 'control' | 'settings'

/** Permitir/Negar/Terminal e respostas de pergunta, pela rota de sempre da ponte; o pedido some na hora e volta se a ponte recusar */
function useRemoteAnswers(allRequests: PermissionRequest[], note: NoteTarget, onRevoked: () => void) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set())
  const requests = allRequests.filter((r) => !hidden.has(r.id))
  const post = useCallback(
    async (id: string, body: Parameters<typeof answerRequest>[1]) => {
      setHidden((cur) => new Set(cur).add(id))
      const result = await answerRequest(note, body)
      if (result.ok) return
      if (result.error === 'revoked') onRevoked()
      // 409 (já respondido, notch fechado, Modo Jogo) e erro de rede: o pedido volta a aparecer se ainda existe no PC
      if (result.error !== 'gone') {
        setHidden((cur) => {
          const next = new Set(cur)
          next.delete(id)
          return next
        })
      }
    },
    [note, onRevoked],
  )
  const decide = useCallback(
    (request: PermissionRequest, decision: PermissionDecision) => {
      void post(request.id, { id: request.id, decision: decision === 'permitir' ? 'allow' : decision === 'negar' ? 'deny' : 'terminal' })
    },
    [post],
  )
  const answer = useCallback(
    (request: PermissionRequest, answers: QuestionAnswers) => {
      const picks = answersToIndexes(request.questions ?? [], answers)
      if (picks) void post(request.id, { id: request.id, decision: 'answer', answers: picks })
    },
    [post],
  )
  return { requests, decide, answer }
}

/**
 * Aba Agora: os cartões e, por cima deles, a Fila e os Agentes (como a Fila e os Agentes do notch do PC). Os hooks de dados ficam sempre montados
 * para o número do botão andar ao vivo; saiu da aba (ou o módulo foi desligado no PC) volta para os cartões.
 */
function RemoteAgora({ note, active, onRevoked }: { note: NoteTarget; active: boolean; onRevoked: () => void }) {
  const [view, setView] = useState<AgoraView>('cards')
  const agentGroups = useAgents()
  const queue = useQueue()
  const queueModule = useModule('queue')
  const claudeModule = useModule('claude')
  const queueOn = queueModule && claudeModule
  const agentsOn = useModule('agents')
  const shown: AgoraView = !active || (view === 'queue' && !queueOn) || (view === 'agents' && !agentsOn) ? 'cards' : view
  if (view !== shown) setView(shown)
  const { sessions, requests: allRequests, limit, tick } = useClaude()
  const { settings } = useNotchSettings()
  const usage = claudeUsage(useUsage(settings.usageAccounts).sources)
  const { requests, decide, answer } = useRemoteAnswers(allRequests, note, onRevoked)
  const { sessions: media, images } = useMedia()
  const clock = useClock()
  const now = Math.max(useNow(5000, true), tick)
  const playing = media.find((m) => m.playing)
  const mood = moodFor(sessions, requests, tick, limit, isNearLimit(usage), settings.neko)
  const look = nekoLook(sessions, Boolean(playing))
  const mediaAction = useCallback((id: string, action: 'playpause' | 'next' | 'prev') => send({ type: 'media', id, action }), [])
  if (shown === 'queue') {
    return (
      <RemoteScreen title="Fila" onBack={() => setView('cards')}>
        <QueueTab items={queue.items} targets={queue.targets} actions={queue.actions} project="" autoSend={settings.autoQueue} onTyping={NO_OP} />
      </RemoteScreen>
    )
  }
  if (shown === 'agents') {
    return (
      <RemoteScreen title="Agentes" onBack={() => setView('cards')}>
        <AgentsTab groups={agentGroups} sessions={sessions} now={now} onFocus={NO_OP} lead={<SessionStrip overview={sessionOverview(sessions, requests, agentGroups)} onFocus={NO_OP} />} />
      </RemoteScreen>
    )
  }
  return (
    <div className="notch-remote flex flex-col gap-3">
      <ClaudeCard sessions={sessions} requests={requests} now={now} onDecide={decide} onAnswer={answer} onFocus={NO_OP} limit={limit} agents={agentGroups} onAgents={agentsOn ? () => setView('agents') : undefined} />
      <ViewButtons queue={queueOn} queueCount={queue.items.length} agents={agentsOn} agentsSummary={agentsSummary(agentGroups)} onOpen={setView} />
      <MediaCard sessions={media} images={images} now={now} onAction={mediaAction} onFocus={NO_OP} />
      <div className="grid grid-cols-[1fr_1.4fr] gap-3">
        <ClockCard now={clock} next={null} onOpen={NO_OP} />
        <MascotCard mood={mood} look={look} hint={describeLook(look, usage)} shortHint={describeLook(look, usage, true)} />
      </div>
    </div>
  )
}

/**
 * Aba Note (a aba "Controle" do app) com as mesmas telas do notch do PC: controles, sistema, Som, Bluetooth, Docker e Impressora.
 * Os hooks de dados ficam sempre montados (o estado não se perde ao trocar de aba); a tela só monta com `active`, e é isso que liga os vigias no PC
 * (deviceWatch, audioWatch, btWatch, dockerWatch, printerWatch): trocar de aba os desliga. Cabe numa altura fixa e cada tela rola por dentro.
 */
function RemoteNote({ active }: { active: boolean }) {
  const { controls, system, patch } = useDevice(active)
  const { devices: accessories, refresh: refreshBattery } = useAccessories()
  const { images } = useMedia()
  const game = useGameMode()
  const printerModule = useModule('printer')
  const printer = usePrinter(printerModule, game)
  const base = useDeviceActions(patch)
  const { settings } = useNotchSettings() // a aba segue o desenho do PC (o que ele escondeu e a ordem)
  const [confirmGame, setConfirmGame] = useState(false)
  // Ligar o Modo Jogo fecha apps no PC: no celular passa por uma tela de confirmação e vai com `confirm` (a ponte recusa sem ele). Desligar vai direto
  const actions = useMemo<DeviceActions>(() => ({ ...base, gameMode: (on) => (on ? setConfirmGame(true) : send({ type: 'gameMode', on: false })) }), [base])
  // Saiu da aba com a confirmação aberta: ao voltar, começa de novo
  if (!active && confirmGame) setConfirmGame(false)
  // Aba aberta: bateria dos acessórios atualizada (o host só lê de novo se a última leitura estiver velha)
  useEffect(() => {
    if (active) refreshBattery()
  }, [active, refreshBattery])
  if (!active) return null
  return (
    <div className="notch-remote flex h-[calc(100dvh-13rem)] min-h-96 flex-col gap-2">
      {confirmGame ? (
        <div className="flex flex-col gap-3">
          <ConfirmStep
            title="Ligar o Modo Jogo?"
            text="Fecha os apps da lista do Modo Jogo no PC e muda o desempenho para jogar. Para desfazer, desligue o Modo Jogo por aqui."
            cancel="Cancelar"
            ok="Ligar"
            onCancel={() => setConfirmGame(false)}
            onOk={() => {
              setConfirmGame(false)
              send({ type: 'gameMode', on: true }, { confirm: true })
            }}
          />
        </div>
      ) : (
        <NoteTab controls={controls} system={system} actions={actions} images={images} accessories={accessories} printer={printer} layout={settings.control} />
      )}
    </div>
  )
}

/** Moldura do espelho: instala o transporte do note, mostra a faixa de problema e "Conectando…" até o primeiro lote */
export function PhoneNotch({ note, tab, onRevoked }: { note: NoteTarget; tab: RemoteTab; onRevoked: () => void }) {
  const { host, token } = note
  const [status, setStatus] = useState<MirrorStatus>({ state: 'connecting', problem: null, ready: false })
  const transport = useMemo(() => createMirrorTransport({ host, token }, setStatus), [host, token])
  // Os filhos assinam em useEffect (passivo); o transporte entra em useLayoutEffect, que o React roda antes de qualquer efeito passivo da árvore
  useLayoutEffect(() => {
    const restore = installTransport(transport)
    transport.start()
    return () => {
      transport.stop()
      restore()
    }
  }, [transport])
  useEffect(() => {
    if (status.state === 'revoked') onRevoked()
  }, [status.state, onRevoked])

  const note2 = useMemo(() => ({ host, token }), [host, token])
  return (
    <div className="flex flex-col gap-3">
      {status.problem && (
        <p role="status" className="rounded-xl bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
          {PROBLEM_TEXT[status.problem]}
        </p>
      )}
      {status.state === 'offline' && (
        <p role="status" className="text-sm text-amber-300">
          Sem resposta do PC. Tentando de novo…
        </p>
      )}
      {!status.ready && !status.problem && <p className="rounded-2xl bg-white/[0.06] p-4 text-sm text-white/45">Conectando ao notch…</p>}
      <RemoteContext.Provider value={true}>
        <RemoteCaps>
          <div className={status.ready ? '' : 'hidden'}>
            {tab === 'now' && (
              <div className="mb-3">
                <ThinRow />
              </div>
            )}
            {/* As duas abas ficam montadas: o estado vem do espelho e não se perde ao trocar (a Agora só fica escondida; a Note só liga os vigias com `active`) */}
            <div className={tab === 'now' ? '' : 'hidden'}>
              <RemoteAgora key={`${host}-${token}`} note={note2} active={tab === 'now'} onRevoked={onRevoked} />
            </div>
            <RemoteNote active={tab === 'control'} />
          </div>
        </RemoteCaps>
        {/* os Ajustes ficam fora do RemoteCaps: precisam das capacidades de verdade do PC (Dock, módulos indisponíveis) */}
        {tab === 'settings' && status.ready && <RemoteSettings />}
      </RemoteContext.Provider>
    </div>
  )
}

/** Capacidades como o celular as vê (só as de REMOTE_CAPS = 'keep' valem o que o PC disse) e os módulos ligados no notch do PC (config espelhada) */
function RemoteCaps({ children }: { children: React.ReactNode }) {
  const real = useCapabilities()
  const caps = useMemo(() => remoteCapabilities(real), [real])
  const { settings } = useNotchSettings()
  const modules = useActiveModules(settings.modules, caps)
  return (
    <CapabilitiesContext.Provider value={caps}>
      <ModulesContext.Provider value={modules}>{children}</ModulesContext.Provider>
    </CapabilitiesContext.Provider>
  )
}
