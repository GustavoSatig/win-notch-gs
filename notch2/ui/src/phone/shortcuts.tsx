import { useCallback, useEffect, useRef, useState } from 'react'
import { BTN, Section } from './control-parts'
import { ConfirmStep } from './confirm-sheet'
import { CONTROL_ERROR_TEXT, type ShortcutProgress } from './control-logic'
import { fetchShortcuts, sendAction, type NoteTarget } from './phone-api'
import { ARM_MS } from './power-confirm'
import { anyRunning, CONFIRM_TEXT, confirmTitle, isRunning, progressText, type PhoneShortcut, type ShortcutsData } from './shortcuts-logic'
import { LIST_PROBLEM_TEXT } from './apps-logic'
import { SHORTCUT_EMOJI } from '../lib/shortcuts'

// "Atalhos" (aba Controle): botões grandes que rodam as sequências configuradas no PC (Ajustes › Atalhos). O celular só manda o id do atalho;
// quem roda os passos é o notch. O andamento ("Modo trabalho · passo 2 de 4") vem do estado do PC (a consulta de 3 s do controle).
// Atalho com Modo Jogo ou bloqueio do Windows pede confirmação aqui e a ponte confere de novo pela lista dela.

const REFRESH_MS = 30_000 // a ponte também guarda a lista por 30 s

export function PcShortcuts({ note, progress, disabled, onRevoked, onStarted }: { note: NoteTarget; progress: ShortcutProgress | null; disabled: boolean; onRevoked: () => void; onStarted: () => void }) {
  const { host, token } = note
  const [data, setData] = useState<ShortcutsData | null>(null)
  const [confirm, setConfirm] = useState<PhoneShortcut | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)
  const alive = useRef(true)
  const at = useRef(0)

  const load = useCallback(async () => {
    const result = await fetchShortcuts({ host, token })
    if (!alive.current) return
    at.current = Date.now()
    if (result.ok) setData(result.data)
    else if (result.error === 'revoked') onRevoked()
  }, [host, token, onRevoked])

  useEffect(() => {
    alive.current = true
    const refresh = () => {
      if (document.visibilityState === 'visible' && (!at.current || Date.now() - at.current >= REFRESH_MS)) void load()
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      alive.current = false
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [load])

  const run = async (shortcut: PhoneShortcut) => {
    setConfirm(null)
    setBusy(true)
    setNotice(null)
    const result = await sendAction({ host, token }, { action: 'shortcut.run', value: shortcut.id, ...(shortcut.confirm ? { confirm: true } : {}) })
    if (!alive.current) return
    setBusy(false)
    if (result.ok) {
      setNotice({ ok: true, text: `${shortcut.name}: começou` })
      onStarted()
    } else {
      if (result.error === 'revoked') onRevoked()
      setNotice({ ok: false, text: result.error === 'busy' ? 'Outro atalho já está rodando no PC.' : result.error === 'failed' ? 'Esse atalho não existe mais no PC. Atualize a lista.' : CONTROL_ERROR_TEXT[result.error] })
      if (result.error === 'failed') void load()
    }
  }

  const items = data?.items ?? []
  if (data && !data.problem && items.length === 0) return null // nenhum atalho configurado: a seção nem aparece

  return (
    <Section title="Atalhos">
      {data?.problem && <p className="text-xs text-white/45">{LIST_PROBLEM_TEXT[data.problem]}</p>}
      {!data && <p className="text-sm text-white/45">Carregando…</p>}
      {confirm ? (
        <ConfirmStep title={confirmTitle(confirm.name)} text={CONFIRM_TEXT} cancel="Cancelar" ok="Rodar" armMs={ARM_MS} disabled={busy} onCancel={() => setConfirm(null)} onOk={() => void run(confirm)} />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {items.map((s) => {
            const on = isRunning(progress, s.id)
            return (
              <button
                key={s.id}
                type="button"
                disabled={busy || disabled || anyRunning(progress)}
                aria-pressed={on}
                onClick={() => (s.confirm ? setConfirm(s) : void run(s))}
                className={`${BTN} h-16 flex-col gap-0.5 ${on ? 'ring-emerald-300/60' : ''}`}
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  {SHORTCUT_EMOJI[s.icon]}
                </span>
                <span className="max-w-full truncate">{s.name}</span>
              </button>
            )
          })}
        </div>
      )}
      {progress && (
        <p role="status" className={`text-sm ${progress.error ? 'text-amber-300' : 'text-emerald-300'}`}>
          {progressText(items.find((s) => s.id === progress.id)?.name ?? 'Atalho', progress)}
        </p>
      )}
      {notice && (
        <p role="status" className={`text-sm ${notice.ok ? 'text-emerald-300' : 'text-amber-300'}`}>
          {notice.text}
        </p>
      )}
    </Section>
  )
}

