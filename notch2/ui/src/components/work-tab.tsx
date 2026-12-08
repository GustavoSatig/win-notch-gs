import { useEffect, useState, type ReactNode } from 'react'
import { Briefcase, Copy, RotateCw } from 'lucide-react'
import { useNow } from '../hooks/use-now'
import type { WorkApi } from '../hooks/use-work'
import { actionErrorLabel, pauseLabel, statusLabel, updatedLabel, type WorkAction } from '../lib/work'
import { WorkRow } from './work-row'

const RESULT_MS = 10_000 // a linha do resultado da ação some em 10 s (conta só com a aba à mostra)
const RESULT_MAX_AGE_MS = 60_000 // resultado mais velho que isto não aparece ao abrir a aba

interface WorkTabProps {
  work: WorkApi
}

// Aba Trabalho: tickets acompanhados (branches do workspace e fixados) com build, container, links e status.
// O host consulta o adaptador da máquina; aqui só se mostra o estado e se mandam as ações (o host confere tudo de novo).
export function WorkTab({ work }: WorkTabProps) {
  const { state } = work
  const now = useNow(30_000, true)
  const busy = state.action?.state === 'running'
  const result = useActionResult(state.action)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2 px-1">
        <span className="text-[12.5px] font-semibold text-white/85">Trabalho</span>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">{state.paused ? pauseLabel(state.paused) : updatedLabel(state.updatedAt, now)}</span>
        <button
          type="button"
          onClick={work.refresh}
          title="Consultar todos os tickets agora"
          className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
        >
          <RotateCw size={12} className={state.checking ? 'animate-spin' : undefined} />
          Atualizar
        </button>
      </div>

      {state.error?.code === 'login' && (
        <Band tone="red" text={state.error.message || 'Sem login no serviço do trabalho'}>
          {state.error.help && (
            <button
              type="button"
              onClick={work.copyHelp}
              title="Copiar o comando de login para colar num terminal"
              className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-white/90 px-2.5 text-[11px] font-semibold text-black transition hover:bg-white active:scale-95"
            >
              <Copy size={11} />
              Copiar comando
            </button>
          )}
        </Band>
      )}
      {state.error?.code === 'config' && <Band tone="amber" text={state.error.message || 'Config do trabalho inválida'} />}
      {result && <Band tone={result.tone} text={result.text} />}

      <section className="card flex min-h-0 flex-1 flex-col py-1.5">
        {state.items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <span className="grid size-9 place-items-center rounded-full bg-white/[0.06] text-white/40">
              <Briefcase size={17} />
            </span>
            <p className="max-w-[420px] text-[11.5px] leading-snug text-white/45">Nenhum ticket acompanhado: nenhuma branch do padrão no workspace e nenhum fixado.</p>
          </div>
        ) : (
          <div className="notch-scroll -mr-1.5 flex min-h-0 flex-1 flex-col overflow-y-auto pr-1.5">
            {state.items.map((item) => (
              <WorkRow
                key={item.id}
                item={item}
                canMark={state.canMark}
                busy={busy}
                onOpen={(url) => work.open(item.id, url)}
                onCopy={(url) => work.copy(item.id, url)}
                onMark={(status) => work.mark(item.id, status)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

const BAND_TONE = {
  red: 'bg-red-400/10 text-red-200/90',
  amber: 'bg-amber-300/10 text-amber-200/90',
  green: 'bg-emerald-400/10 text-emerald-200/90',
  gray: 'bg-white/[0.06] text-white/60',
} as const
type BandTone = keyof typeof BAND_TONE

// Faixa de uma linha no topo da aba (login, config, resultado da ação)
function Band({ tone, text, children }: { tone: BandTone; text: string; children?: ReactNode }) {
  return (
    <div className={`flex min-h-8 shrink-0 items-center gap-2 rounded-xl px-3 py-1 text-[11.5px] font-medium ${BAND_TONE[tone]}`}>
      <span className="min-w-0 flex-1 truncate" title={text}>
        {text}
      </span>
      {children}
    </div>
  )
}

// Texto da ação de status: rodando enquanto o host não responde; o resultado fica 10 s
function useActionResult(action: WorkAction | null): { tone: BandTone; text: string } | null {
  const key = action ? `${action.id}|${action.status}|${action.at}|${action.state}` : ''
  const [hidden, setHidden] = useState('')
  const finished = !!action && action.state !== 'running'
  useEffect(() => {
    if (!finished) return
    const timer = window.setTimeout(() => setHidden(key), RESULT_MS)
    return () => window.clearTimeout(timer)
  }, [finished, key])
  const [mountedAt] = useState(() => Date.now())
  if (!action || hidden === key) return null
  if (action.state === 'running') return { tone: 'gray', text: `${action.id}: marcando ${statusLabel(action.status)}…` }
  const at = Date.parse(action.at)
  if (Number.isFinite(at) && mountedAt - at > RESULT_MAX_AGE_MS) return null
  if (action.state === 'ok') {
    const text = action.previous ? `${statusLabel(action.previous)} → ${statusLabel(action.status)}` : statusLabel(action.status)
    return { tone: 'green', text: `${action.id}: ${text}` }
  }
  return { tone: 'red', text: `${action.id}: ${actionErrorLabel(action.error ?? 'failed')}` }
}
