import { useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, CircleCheck, Copy, Flame, FolderOpen, LoaderCircle, Printer, RotateCw, Snowflake, TriangleAlert } from 'lucide-react'
import { useNow } from '../hooks/use-now'
import { useRemote } from '../hooks/use-remote'
import type { PrinterApi } from '../hooks/use-printer'
import { actionErrorText, canCool, configErrorText, formatAge, formatDuration, formatTemp, hotMinutes, netErrorText, phaseLabel, type PrinterState } from '../lib/printer'

const CONFIRM_MS = 6_000 // a confirmação do "Esfriar tudo" se cancela sozinha
const RESULT_MS = 8_000 // o resultado do esfriar fica na tela por isso

interface PrinterViewProps {
  printer: PrinterApi
  onBack: () => void
}

// Tela Note › Impressora: estado, % e tempo restante, temperaturas e "Esfriar tudo" (só com clique e confirmação).
// Abrir a tela liga a leitura rápida do host (printerWatch); a chave de API nunca chega aqui (só hasKey)
export function PrinterView({ printer, onBack }: PrinterViewProps) {
  const { state, actions } = printer
  const now = useNow(1000, true)
  const { watch } = actions

  useEffect(() => {
    watch(true)
    return () => watch(false)
  }, [watch])

  const live = state.status === 'ok' || state.status === 'disconnected' || state.status === 'auth' || state.status === 'unreachable'
  const where = state.endpoint === 'fallback' ? 'endereço reserva' : state.endpoint === 'primary' && state.hasFallback ? 'endereço principal' : null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Impressora
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">
          {[state.name, state.version ? `OctoPrint ${state.version}` : null, where].filter(Boolean).join(' · ')}
        </span>
        {live && (
          <button
            type="button"
            onClick={actions.refresh}
            title="Consultar o OctoPrint agora"
            className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            <RotateCw size={12} className={state.checking ? 'animate-spin' : undefined} />
            Atualizar
          </button>
        )}
      </div>
      <Body state={state} now={now} printer={printer} />
    </div>
  )
}

function Body({ state, now, printer }: { state: PrinterState; now: number; printer: PrinterApi }) {
  const { actions } = printer
  const remote = useRemote() // celular: abrir a pasta de dados e copiar o modelo ficam no PC
  switch (state.status) {
    case 'off':
      return <Notice icon={<Printer size={19} />} title="Módulo desligado" text="Ligue a Impressora 3D em Ajustes › Módulos." />
    case 'unconfigured':
      return remote ? (
        <Notice icon={<Printer size={19} />} title="Impressora sem configuração" text="Crie o octoprint.json no PC para ligar a leitura. O celular só mostra o estado." />
      ) : (
        <Configure state={state} actions={actions} />
      )
    case 'connecting':
      return (
        <section className="card flex min-h-0 flex-1 flex-col py-3">
          <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/40">
            <LoaderCircle size={13} className="animate-spin" /> Conectando ao OctoPrint…
          </p>
        </section>
      )
    case 'auth':
      return (
        <Notice
          tone="red"
          icon={<TriangleAlert size={19} />}
          title="Chave recusada"
          text="O OctoPrint recusou a chave (401 ou 403). Confira a apiKey no arquivo; ao salvar, o notch lê de novo."
          detail={remote ? null : state.configPath}
          action={remote ? undefined : <FolderButton onClick={actions.openFolder} />}
        />
      )
    case 'disconnected':
      return (
        <Notice
          icon={<Printer size={19} />}
          title="Impressora desligada ou sem conexão"
          text="O OctoPrint respondeu, mas a impressora não está conectada a ele. Ligue a impressora e conecte no OctoPrint."
          detail={state.stateText}
        />
      )
    case 'unreachable':
      return state.updatedAt ? (
        <>
          <Band tone="red" text={`Sem resposta do OctoPrint: ${netErrorText(state.netError) || 'erro de rede'}. Mostrando a última leitura.`} />
          <Readings state={state} now={now} printer={printer} stale />
        </>
      ) : (
        <Notice icon={<Printer size={19} />} title="Sem resposta do OctoPrint" text={`${capitalize(netErrorText(state.netError) || 'erro de rede')}. Tento de novo a cada minuto.`} />
      )
    default:
      return <Readings state={state} now={now} printer={printer} />
  }
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

// Leitura boa: faixa âmbar de aquecida e parada, estado e temperaturas
function Readings({ state, now, printer, stale = false }: { state: PrinterState; now: number; printer: PrinterApi; stale?: boolean }) {
  const remote = useRemote() // celular: coluna única que rola por dentro
  const printing = state.phase === 'printing' || state.phase === 'paused'
  const minutes = hotMinutes(state.hotSince, now)
  const hot = minutes !== null && !stale
  return (
    <>
      {hot && (
        <Band tone="amber" text={`${state.phase === 'paused' ? 'Pausada e aquecida' : 'Aquecida e parada'} há ${minutes} min`}>
          <Flame size={13} className="shrink-0" />
        </Band>
      )}
      <div className={`grid min-h-0 flex-1 gap-3 ${remote ? 'notch-scroll grid-cols-1 auto-rows-min overflow-y-auto' : 'grid-cols-[1.2fr_1fr]'} ${stale ? 'opacity-55' : ''}`}>
        <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-3">
          <Heading>Estado</Heading>
          <p className="truncate px-1.5 text-[19px] leading-6 font-semibold text-white" title={state.stateText ?? undefined}>
            {phaseLabel(state.phase, state.stateText)}
          </p>
          {printing ? (
            <div className="flex flex-col gap-1.5 px-1.5">
              <div className="flex items-baseline gap-2 text-[11.5px] text-white/60 tabular-nums">
                <b className="text-[15px] font-semibold text-white">{state.progress === null ? '–' : `${String(Math.round(state.progress * 10) / 10).replace('.', ',')}%`}</b>
                <span className="min-w-0 flex-1 truncate">falta {formatDuration(state.timeLeft)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-sky-400 transition-[width] duration-700 ease-out" style={{ width: `${state.progress ?? 0}%` }} />
              </div>
              {state.file && (
                <p className="truncate text-[11.5px] text-white/55" title={state.file}>
                  {state.file}
                </p>
              )}
            </div>
          ) : (
            <p className="px-1.5 text-[11.5px] text-white/45">{state.stateText && state.phase === 'other' ? state.stateText : state.phase === 'error' ? 'A impressora reportou um erro.' : 'Sem impressão em andamento.'}</p>
          )}
          <p className="mt-auto px-1.5 text-[10.5px] text-white/30">Atualizado {formatAge(state.updatedAt, now)}</p>
        </section>
        <section className="card flex min-h-0 min-w-0 flex-col gap-1 py-3">
          <Heading>Temperaturas</Heading>
          <TempRow label="Bico" text={formatTemp(state.tool)} hot={(state.tool.target ?? 0) > 0} />
          <TempRow label="Mesa" text={formatTemp(state.bed)} hot={(state.bed.target ?? 0) > 0} />
          <CoolBox state={state} now={now} printer={printer} disabled={stale} />
        </section>
      </div>
    </>
  )
}

function TempRow({ label, text, hot }: { label: string; text: string; hot: boolean }) {
  return (
    <div className="flex items-center gap-2 px-1.5 text-[12px]">
      <span className={`size-1.5 shrink-0 rounded-full ${hot ? 'bg-amber-300' : 'bg-white/20'}`} />
      <span className="w-10 shrink-0 font-medium text-white/60">{label}</span>
      <span className="min-w-0 flex-1 truncate text-right font-medium text-white/90 tabular-nums">{text}</span>
    </div>
  )
}

// "Esfriar tudo": clique, confirmação de 6 s e o resultado. Imprimindo ou sem alvo ligado, o botão fica desligado
function CoolBox({ state, now, printer, disabled }: { state: PrinterState; now: number; printer: PrinterApi; disabled: boolean }) {
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirming])

  const action = state.action
  const at = action ? Date.parse(action.at) : NaN
  const showResult = action && (action.state === 'running' || !Number.isFinite(at) || now - at < RESULT_MS)
  const allowed = canCool(state) && !disabled && action?.state !== 'running'
  const printing = state.phase === 'printing'
  const title = printing ? 'Não dá para esfriar imprimindo' : !canCool(state) ? 'Os alvos já estão em 0' : 'Zerar o alvo do bico e da mesa'

  return (
    <div className="mt-auto flex flex-col gap-1.5 px-1.5">
      {showResult && action && (
        <p className={`flex items-center gap-1.5 text-[11.5px] font-medium ${action.state === 'error' ? 'text-red-300' : action.state === 'ok' ? 'text-emerald-300' : 'text-white/60'}`}>
          {action.state === 'running' && <LoaderCircle size={12} className="animate-spin" />}
          {action.state === 'ok' && <Check size={12} />}
          {action.state === 'running' ? 'Esfriando…' : action.state === 'ok' ? 'Alvos zerados' : actionErrorText(action.error)}
        </p>
      )}
      {confirming ? (
        <div className="flex flex-col gap-1.5 rounded-xl bg-white/[0.06] p-2">
          <p className="text-[11.5px] leading-snug text-white/80">
            Zerar o alvo do bico e da mesa?
            {state.phase === 'paused' && <span className="text-amber-200"> A impressão pausada pode estragar.</span>}
          </p>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                setConfirming(false)
                printer.actions.cool()
              }}
              className="flex h-7 flex-1 items-center justify-center gap-1.5 rounded-full bg-white/90 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
            >
              <Snowflake size={13} />
              Esfriar
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="flex h-7 flex-1 items-center justify-center rounded-full bg-white/[0.08] text-[12px] font-semibold text-white/75 transition hover:bg-white/[0.14] hover:text-white"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={!allowed}
          title={title}
          onClick={() => setConfirming(true)}
          className="flex h-8 items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] text-[12px] font-semibold text-white/80 transition enabled:hover:bg-white/[0.12] enabled:hover:text-white disabled:opacity-40"
        >
          <Snowflake size={14} />
          Esfriar tudo
        </button>
      )}
    </div>
  )
}

// Sem o octoprint.json (ou com ele inválido): onde ele fica, o modelo para copiar e a pasta
function Configure({ state, actions }: { state: PrinterState; actions: PrinterApi['actions'] }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[1.1fr_1fr] gap-3">
      <section className="card flex min-h-0 min-w-0 flex-col gap-1.5 py-3">
        <Heading>Configurar a impressora</Heading>
        <p className="px-1.5 text-[11.5px] leading-snug text-white/55">
          {state.configError ? <span className="text-amber-200">{configErrorText(state.configError)} </span> : null}
          Crie o arquivo abaixo com a chave do OctoPrint (Application Key). Use o IP do Tailscale em <b className="font-semibold text-white/75">url</b>. O notch lê na hora ao salvar.
        </p>
        <p className="px-1.5 font-mono text-[10.5px] leading-snug break-all text-white/45 select-text">{state.configPath}</p>
        <div className="mt-auto flex gap-1.5 px-1.5">
          <button
            type="button"
            onClick={() => {
              actions.copyTemplate()
              setCopied(true)
            }}
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/90 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
          >
            {copied ? <CircleCheck size={14} /> : <Copy size={14} />}
            {copied ? 'Copiado' : 'Copiar modelo'}
          </button>
          <FolderButton onClick={actions.openFolder} />
        </div>
      </section>
      <section className="card flex min-h-0 min-w-0 flex-col py-3">
        <Heading>Modelo</Heading>
        <pre className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto px-1.5 pr-1.5 font-mono text-[10.5px] leading-snug text-white/70 select-text">{state.template ?? ''}</pre>
      </section>
    </div>
  )
}

function FolderButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Abrir a pasta de dados do notch"
      className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] text-[12px] font-semibold text-white/80 transition hover:bg-white/[0.14] hover:text-white"
    >
      <FolderOpen size={14} />
      Abrir pasta
    </button>
  )
}

function Heading({ children }: { children: ReactNode }) {
  return <h3 className="px-1.5 pb-0.5 text-[10.5px] font-semibold tracking-wide text-white/40 uppercase">{children}</h3>
}

const BAND_TONE = { red: 'bg-red-400/10 text-red-200/90', amber: 'bg-amber-300/10 text-amber-200/90' } as const

function Band({ tone, text, children }: { tone: keyof typeof BAND_TONE; text: string; children?: ReactNode }) {
  return (
    <div className={`flex min-h-8 shrink-0 items-center gap-2 rounded-xl px-3 py-1 text-[11.5px] font-medium ${BAND_TONE[tone]}`}>
      {children}
      <span className="min-w-0 flex-1 truncate" title={text}>
        {text}
      </span>
    </div>
  )
}

function Notice({ title, text, detail, icon, tone, action }: { title: string; text: string; detail?: string | null; icon: ReactNode; tone?: 'red'; action?: ReactNode }) {
  return (
    <section className="card flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-3 text-center">
      <span className={`grid size-10 place-items-center rounded-full ${tone === 'red' ? 'bg-red-400/10 text-red-300' : 'bg-white/[0.06] text-white/45'}`}>{icon}</span>
      <p className="text-[13px] font-semibold text-white/85">{title}</p>
      <p className="max-w-[420px] text-[11.5px] text-white/45">{text}</p>
      {detail && (
        <p className="max-w-[560px] truncate font-mono text-[10px] text-white/25" title={detail}>
          {detail}
        </p>
      )}
      {action && <div className="flex w-40">{action}</div>}
    </section>
  )
}
