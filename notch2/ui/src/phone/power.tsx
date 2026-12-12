import { useCallback, useEffect, useRef, useState } from 'react'
import { BTN, Section } from './control-parts'
import { ConfirmStep } from './confirm-sheet'
import { CONTROL_ERROR_TEXT, type ControlAction, type PendingPower } from './control-logic'
import { sendAction, type NoteTarget } from './phone-api'
import { pendingSeconds, pendingText, POWER_ACTION, POWER_KINDS, POWER_LABEL, POWER_NOTE, powerSteps, requestedText, type PowerKind } from './power-confirm'

// "Energia": bloquear, suspender, reiniciar, desligar e sair da conta. As quatro últimas pedem três confirmações aqui e, depois, uma contagem de
// 15 s no notch do PC com Cancelar. Enquanto a contagem anda, esta seção mostra o tempo e um Cancelar (pc.cancel). Quem executa é o notch do PC.

const CLOCK_MS = 1000

export function PcPower({ note, pcName, gameMode, problem, pending, onChanged, onRevoked }: { note: NoteTarget; pcName: string; gameMode: boolean; problem: boolean; pending: PendingPower | null; onChanged: () => void; onRevoked: () => void }) {
  const { host, token } = note
  const [flow, setFlow] = useState<{ kind: PowerKind; step: 0 | 1 | 2 } | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // O número do banner anda de 1 em 1 s, só com contagem em andamento
  const until = pending?.until
  useEffect(() => {
    if (!until) return
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => window.clearInterval(timer)
  }, [until])

  const run = useCallback(
    async (action: ControlAction, done: string) => {
      setBusy(true)
      setNotice(null)
      // suspender, reiniciar, desligar e sair levam confirm (a ponte recusa sem ele); bloquear e cancelar não
      const result = await sendAction({ host, token }, action === 'windows.lock' || action === 'pc.cancel' ? { action } : { action, confirm: true })
      if (!alive.current) return
      setBusy(false)
      if (result.ok) {
        setNotice({ ok: true, text: done })
        setNow(Date.now())
        onChanged()
      } else {
        if (result.error === 'revoked') onRevoked()
        setNotice({ ok: false, text: CONTROL_ERROR_TEXT[result.error] })
      }
    },
    [host, token, onChanged, onRevoked],
  )

  const heavyOff = gameMode || problem
  const seconds = pending ? pendingSeconds(pending.until, now) : 0
  const steps = flow ? powerSteps(flow.kind, pcName) : null

  return (
    <Section title="Energia">
      {pending && (
        <div role="status" className="flex items-center gap-3 rounded-xl bg-rose-400/10 p-3 ring-1 ring-rose-300/25">
          <p className="min-w-0 flex-1 text-sm font-semibold text-rose-100 tabular-nums">{pendingText(pending.action, seconds)}</p>
          <button type="button" disabled={busy || problem} onClick={() => void run('pc.cancel', 'Cancelado.')} className="flex h-10 shrink-0 items-center rounded-lg bg-white px-4 text-sm font-semibold text-black transition active:scale-[0.97] disabled:opacity-40">
            Cancelar
          </button>
        </div>
      )}
      {flow && steps ? (
        <ConfirmStep
          key={`${flow.kind}-${flow.step}`}
          title={steps[flow.step].title}
          text={steps[flow.step].text}
          cancel={steps[flow.step].cancel}
          ok={steps[flow.step].ok}
          progress={`Confirmação ${flow.step + 1} de 3`}
          disabled={busy}
          onCancel={() => setFlow(null)}
          onOk={() => {
            if (flow.step < 2) {
              setFlow({ kind: flow.kind, step: (flow.step + 1) as 1 | 2 })
              return
            }
            const kind = flow.kind
            setFlow(null)
            void run(POWER_ACTION[kind], requestedText(kind))
          }}
        />
      ) : (
        <>
          <div className="flex gap-2">
            <button type="button" disabled={busy || heavyOff} onClick={() => void run('windows.lock', 'PC bloqueado')} className={BTN}>
              Bloquear o PC
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {POWER_KINDS.map((kind) => (
              <button key={kind} type="button" disabled={busy || heavyOff || pending !== null} onClick={() => setFlow({ kind, step: 0 })} className={BTN}>
                {POWER_LABEL[kind]}
              </button>
            ))}
          </div>
          <p className="text-xs text-white/45">{POWER_NOTE}</p>
          {gameMode && <p className="text-xs text-white/45">No Modo Jogo a energia fica como está.</p>}
        </>
      )}
      {notice && (
        <p role="status" className={`text-sm ${notice.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {notice.text}
        </p>
      )}
    </Section>
  )
}
