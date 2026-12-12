import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { ClaudeCard } from '../components/claude-card'
import { MediaCard } from '../components/media-card'
import { ClockCard, MascotCard } from '../components/side-cards'
import type { PermissionDecision } from '../components/permission-actions'
import { CapabilitiesContext, useCapabilities } from '../hooks/use-capabilities'
import { useClaude } from '../hooks/use-claude'
import { useClock } from '../hooks/use-clock'
import { useMedia } from '../hooks/use-media'
import { useNotchSettings } from '../hooks/use-notch-settings'
import { useNow } from '../hooks/use-now'
import { RemoteContext } from '../hooks/use-remote'
import { useUsage } from '../hooks/use-usage'
import { installTransport, send } from '../lib/bridge'
import { moodFor, type PermissionRequest, type QuestionAnswers } from '../lib/claude'
import { describeLook, claudeUsage, isNearLimit, nekoLook } from '../lib/neko'
import { remoteCapabilities } from '../lib/remote'
import { createMirrorTransport, type MirrorStatus } from './mirror-transport'
import { PROBLEM_TEXT } from './mirror-core'
import { answerRequest, type NoteTarget } from './phone-api'
import { answersToIndexes } from './phone-logic'
import './notch-remote.css'

// O notch do PC dentro do app do celular (aba Agora, com "Notch inteiro no celular" ligado no PC): os MESMOS hooks e cartões do notch,
// alimentados pelo transporte `relay` (long-poll da ponte) em vez do WebView2. Não roda janela, hover, bounds, dock nem menus.
// Pedido do Claude continua por POST /api/claude/answer (o relay recusa `permission`). Contrato: docs/planos/celular-notch-inteiro.md.

const NO_OP = () => {}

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

function RemoteAgora({ note, onRevoked }: { note: NoteTarget; onRevoked: () => void }) {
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
  return (
    <div className="notch-remote flex flex-col gap-3">
      <ClaudeCard sessions={sessions} requests={requests} now={now} onDecide={decide} onAnswer={answer} onFocus={NO_OP} limit={limit} />
      <MediaCard sessions={media} images={images} now={now} onAction={mediaAction} onFocus={NO_OP} />
      <div className="grid grid-cols-[1fr_1.4fr] gap-3">
        <ClockCard now={clock} next={null} onOpen={NO_OP} />
        <MascotCard mood={mood} look={look} hint={describeLook(look, usage)} shortHint={describeLook(look, usage, true)} />
      </div>
    </div>
  )
}

/** Moldura do espelho: instala o transporte do note, mostra a faixa de problema e "Conectando…" até o primeiro lote */
export function PhoneNotch({ note, onRevoked }: { note: NoteTarget; onRevoked: () => void }) {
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
            <RemoteAgora key={`${host}-${token}`} note={note2} onRevoked={onRevoked} />
          </div>
        </RemoteCaps>
      </RemoteContext.Provider>
    </div>
  )
}

/** Capacidades como o celular as vê: só as de REMOTE_CAPS = 'keep' valem o que o PC disse */
function RemoteCaps({ children }: { children: React.ReactNode }) {
  const real = useCapabilities()
  const caps = useMemo(() => remoteCapabilities(real), [real])
  return <CapabilitiesContext.Provider value={caps}>{children}</CapabilitiesContext.Provider>
}
