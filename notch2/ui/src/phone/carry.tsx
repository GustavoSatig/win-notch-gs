import { useEffect, useMemo, useState } from 'react'
import { fetchState } from './phone-api'
import {
  buildCarryLink,
  CARRY_BUILD_ERROR_TEXT,
  CARRY_ERROR_TEXT,
  CARRY_TARGET_ERROR_TEXT,
  CARRY_TTL_MS,
  carryMissing,
  carryTargets,
  classifyCheck,
  openCarry,
  parseCarryTarget,
  type CarryCheck,
  type CarryNote,
  type CarryOpenError,
} from './panel-carry'
import type { PanelNote } from './panel-store'

// "Levar o painel para outro endereço" (gerar o link) e a tela que importa os notes quando o link é aberto no outro endereço.
// Os tokens ficam no aparelho por origem (endereço); o link leva os notes cifrados no fragmento (panel-carry.ts explica o formato).

const BUTTON = 'h-12 w-full rounded-full text-base font-semibold transition active:scale-[0.98] disabled:opacity-50'
const CARD = 'rounded-2xl bg-white/[0.06] p-4'
const FIELD = 'h-11 w-full rounded-xl bg-black/40 px-3 text-base text-white outline-none ring-1 ring-white/15 focus:ring-emerald-400/60'
const OTHER = '@outro'

const clock = (ms: number): string => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Gera o link: escolhe o note (ou outro endereço), mostra "Copiar link" e o aviso de onde abrir. O link só aparece na tela se copiar falhar */
export function CarryLink({ notes, panelHost, onBack }: { notes: readonly PanelNote[]; panelHost: string; onBack: () => void }) {
  const targets = useMemo(() => carryTargets(notes, panelHost), [notes, panelHost])
  const [choice, setChoice] = useState<string>(targets[0]?.host ?? OTHER)
  const [other, setOther] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null)
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null)
  const [expired, setExpired] = useState(false)

  // o link vence em 10 minutos: some da tela junto
  useEffect(() => {
    if (!link) return
    const timer = window.setTimeout(
      () => {
        setLink(null)
        setCopied(null)
        setExpired(true)
      },
      Math.max(0, Math.min(CARRY_TTL_MS, link.expiresAt - Date.now())),
    )
    return () => window.clearTimeout(timer)
  }, [link])

  const generate = async () => {
    setError('')
    setCopied(null)
    setExpired(false)
    setLink(null)
    let host = choice
    if (choice === OTHER) {
      const target = parseCarryTarget(other, panelHost)
      if (!target.ok) return setError(CARRY_TARGET_ERROR_TEXT[target.error])
      host = target.host
    }
    setBusy(true)
    const result = await buildCarryLink(notes, host)
    setBusy(false)
    if (result.ok) setLink({ url: result.url, expiresAt: result.expiresAt })
    else setError(CARRY_BUILD_ERROR_TEXT[result.error])
  }

  const copy = async () => {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link.url)
      setCopied('ok')
    } catch {
      setCopied('fail')
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-4 p-5">
      <h1 className="text-xl font-semibold">Levar o painel para outro endereço</h1>
      <p className="text-sm text-white/65">
        Cada endereço guarda os acessos separado: abrir o app por outro endereço começa vazio. Este link leva os notes daqui para lá, sem parear de novo. Ele vale 10 minutos e dá acesso a todos os notes:
        não envie a ninguém.
      </p>
      <div className={`${CARD} flex flex-col gap-3`} role="radiogroup" aria-label="Endereço de destino">
        <p className="text-sm font-semibold text-white/80">Abrir o painel em</p>
        {targets.map((t) => (
          <button
            key={t.host}
            type="button"
            role="radio"
            aria-checked={choice === t.host}
            onClick={() => setChoice(t.host)}
            className={`flex flex-col rounded-xl px-3 py-2 text-left ring-1 transition active:scale-[0.99] ${choice === t.host ? 'bg-emerald-400/15 ring-emerald-400/60' : 'bg-black/30 ring-white/15'}`}
          >
            <span className="text-sm font-semibold">{t.label}</span>
            <span className="break-all text-xs text-white/50">{t.host}</span>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={choice === OTHER}
          onClick={() => setChoice(OTHER)}
          className={`flex flex-col rounded-xl px-3 py-2 text-left ring-1 transition active:scale-[0.99] ${choice === OTHER ? 'bg-emerald-400/15 ring-emerald-400/60' : 'bg-black/30 ring-white/15'}`}
        >
          <span className="text-sm font-semibold">Outro endereço</span>
        </button>
        {choice === OTHER && (
          <input value={other} onChange={(e) => setOther(e.target.value)} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="maquina.tail1234.ts.net" aria-label="Outro endereço" className={FIELD} />
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      {expired && (
        <p role="status" className="text-sm text-amber-300">
          O link venceu. Gere outro.
        </p>
      )}
      {link ? (
        <div className={`${CARD} flex flex-col gap-3`}>
          <p className="text-sm font-semibold text-emerald-300">Link pronto · vale até {clock(link.expiresAt)}</p>
          <button type="button" onClick={() => void copy()} className={`${BUTTON} bg-emerald-400 text-black`}>
            Copiar link
          </button>
          {copied === 'ok' && (
            <p role="status" className="text-sm text-emerald-300">
              Link copiado.
            </p>
          )}
          {copied === 'fail' && (
            <>
              <p role="alert" className="text-sm text-amber-300">
                Não consegui copiar sozinho. Segure no campo abaixo, selecione tudo e copie.
              </p>
              <input readOnly value={link.url} aria-label="Link do painel" onFocus={(e) => e.currentTarget.select()} className={FIELD} />
            </>
          )}
          <p className="text-sm text-white/65">Abra no Chrome deste celular: cole na barra de endereço do navegador, não no app instalado.</p>
        </div>
      ) : (
        <button type="button" disabled={busy || (choice === OTHER && !other.trim())} onClick={() => void generate()} className={`${BUTTON} bg-emerald-400 text-black`}>
          {busy ? 'Gerando…' : 'Gerar link'}
        </button>
      )}
      <button type="button" onClick={onBack} className="text-center text-sm text-white/55 underline decoration-white/25 underline-offset-4">
        Voltar ao painel
      </button>
    </div>
  )
}

const CHECK_TEXT: Record<CarryCheck | 'pending' | 'repeated', string> = {
  pending: 'Conferindo com o note…',
  ok: 'Conferido: o note respondeu',
  unverified: 'Sem resposta agora (desligado ou sem Tailscale): entra assim mesmo',
  rejected: 'O acesso não vale mais: fica de fora',
  repeated: 'Já está neste painel: não muda',
}
const CHECK_TONE: Record<CarryCheck | 'pending' | 'repeated', string> = {
  pending: 'text-white/45',
  ok: 'text-emerald-300',
  unverified: 'text-amber-300',
  rejected: 'text-rose-300',
  repeated: 'text-white/45',
}

type ImportState = { phase: 'reading' } | { phase: 'error'; error: CarryOpenError } | { phase: 'ready'; notes: CarryNote[]; foreign: number }

/** Abre o link do painel: decifra, confere cada note com o próprio endereço e importa os que faltam quando a pessoa confirma */
export function CarryImport({ blob, carryKey, panelHost, existing, onImport, onCancel }: { blob: string; carryKey: string; panelHost: string; existing: readonly PanelNote[]; onImport: (notes: CarryNote[]) => void; onCancel: () => void }) {
  const [state, setState] = useState<ImportState>({ phase: 'reading' })
  const [checks, setChecks] = useState<Record<string, CarryCheck>>({})

  useEffect(() => {
    let alive = true
    void openCarry(blob, carryKey, panelHost).then((opened) => {
      if (!alive) return
      setState(opened.ok ? { phase: 'ready', notes: opened.notes, foreign: opened.foreign } : { phase: 'error', error: opened.error })
    })
    return () => {
      alive = false
    }
  }, [blob, carryKey, panelHost])

  const missing = useMemo(() => (state.phase === 'ready' ? carryMissing(existing, state.notes) : []), [state, existing])

  // cada note do pacote é conferido no endereço dele, em paralelo, com o token dele só nesse endereço
  useEffect(() => {
    let alive = true
    for (const note of missing) {
      void fetchState({ host: note.host, token: note.token }).then((result) => {
        if (alive) setChecks((previous) => ({ ...previous, [note.host]: classifyCheck(result) }))
      })
    }
    return () => {
      alive = false
    }
  }, [missing])

  if (state.phase === 'reading') {
    return (
      <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-5">
        <h1 className="text-xl font-semibold">Levar o painel para cá</h1>
        <p className="text-sm text-white/55">Abrindo o link…</p>
      </div>
    )
  }
  if (state.phase === 'error') {
    return (
      <div className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-5">
        <h1 className="text-xl font-semibold">Levar o painel para cá</h1>
        <p role="alert" className="text-sm text-rose-300">
          {CARRY_ERROR_TEXT[state.error]}
        </p>
        <button type="button" onClick={onCancel} className={`${BUTTON} bg-white/10 text-white/90 ring-1 ring-white/15`}>
          Ir para o painel
        </button>
      </div>
    )
  }

  const accepted = missing.filter((n) => checks[n.host] === 'ok' || checks[n.host] === 'unverified')
  const waiting = missing.some((n) => checks[n.host] === undefined)
  const statusOf = (note: CarryNote): CarryCheck | 'pending' | 'repeated' => (missing.some((m) => m.host === note.host) ? (checks[note.host] ?? 'pending') : 'repeated')
  return (
    <div className="mx-auto flex min-h-screen max-w-sm flex-col gap-4 p-5">
      <h1 className="text-xl font-semibold">Levar o painel para cá</h1>
      <p className="text-sm text-white/65">Estes notes vêm do painel do outro endereço. Só entram os que ainda não estão aqui.</p>
      {state.notes.length === 0 ? (
        <p className="text-sm text-amber-300">O link não trouxe nenhum note que dê para usar neste endereço.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Notes do link">
          {state.notes.map((note) => {
            const status = statusOf(note)
            return (
              <li key={note.host} className={`${CARD} flex flex-col gap-1`}>
                <span className="text-sm font-semibold">{note.label}</span>
                <span className="break-all text-xs text-white/50">{note.host}</span>
                <span className={`text-xs ${CHECK_TONE[status]}`}>{CHECK_TEXT[status]}</span>
              </li>
            )
          })}
        </ul>
      )}
      {state.foreign > 0 && <p className="text-xs text-white/50">{state.foreign === 1 ? '1 note de outra tailnet ficou de fora.' : `${state.foreign} notes de outra tailnet ficaram de fora.`}</p>}
      {accepted.length > 0 || waiting ? (
        <button type="button" disabled={waiting || accepted.length === 0} onClick={() => onImport(accepted)} className={`${BUTTON} bg-emerald-400 text-black`}>
          {waiting ? 'Conferindo…' : accepted.length === 1 ? 'Importar 1 note' : `Importar ${accepted.length} notes`}
        </button>
      ) : (
        <p className="text-sm text-white/55">Nada novo para importar.</p>
      )}
      <button type="button" onClick={onCancel} className="text-center text-sm text-white/55 underline decoration-white/25 underline-offset-4">
        {accepted.length > 0 || waiting ? 'Cancelar' : 'Ir para o painel'}
      </button>
    </div>
  )
}
