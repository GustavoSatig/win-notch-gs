import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AppWindow, ArrowDown, ChevronLeft, LoaderCircle, Lock, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import { Switch } from './option-row'
import { useBackground } from '../hooks/use-background'
import { SOURCE_LABEL, formatCpu, formatRam, sortRunning, splitStartup, type RunningApp, type RunningSort, type StartupItem } from '../lib/background'

const CONFIRM_MS = 5000 // o aviso de Encerrar volta ao normal se não confirmar nesse tempo

interface BackgroundViewProps {
  onBack: () => void
}

// Tela "Segundo plano": o que abre com o Windows (liga/desliga) à esquerda; o que está rodando (RAM, CPU, encerrar) à direita
export function BackgroundView({ onBack }: BackgroundViewProps) {
  const { startup, running, pending, killing, icons, toggle, kill } = useBackground()
  const [sort, setSort] = useState<RunningSort>('ram')
  const groups = useMemo(() => (startup ? splitStartup(startup) : null), [startup])
  const apps = useMemo(() => (running ? sortRunning(running, sort) : null), [running, sort])
  const enabledCount = groups ? groups.user.filter((i) => pending.get(i.id) ?? i.enabled).length : 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Segundo plano
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">o que abre com o Windows e o que está rodando agora</span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        <section className="card flex min-h-0 min-w-0 flex-col py-3">
          <Heading right={groups && <span className="text-[10.5px] font-medium text-white/40 tabular-nums">{`${enabledCount} de ${groups.user.length} ligados`}</span>}>
            Abre com o Windows
          </Heading>
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            {!groups ? (
              <Loading />
            ) : (
              <>
                {groups.user.map((item) => (
                  <StartupRow key={item.id} item={item} icon={item.icon ? icons.get(item.icon) : undefined} pending={pending.get(item.id)} onToggle={toggle} />
                ))}
                {groups.admin.length > 0 && (
                  <p
                    className="mt-2 mb-0.5 flex items-center gap-1.5 px-1.5"
                    title="Para mudar estes, abra o Gerenciador de Tarefas ou os Serviços como administrador"
                  >
                    <span className="flex h-[18px] items-center gap-1 rounded-full bg-amber-300/[0.12] px-2 text-[10px] font-semibold tracking-wide text-amber-200/90 uppercase">
                      <ShieldAlert size={11} />
                      precisa de admin
                    </span>
                    <span className="truncate text-[10.5px] text-white/35">só leitura</span>
                  </p>
                )}
                {groups.admin.map((item) => (
                  <StartupRow key={item.id} item={item} icon={item.icon ? icons.get(item.icon) : undefined} onToggle={toggle} />
                ))}
              </>
            )}
          </div>
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col py-3">
          <Heading
            right={
              <span className="flex items-center">
                <SortButton label="RAM" active={sort === 'ram'} onClick={() => setSort('ram')} width="w-[58px]" />
                <SortButton label="CPU" active={sort === 'cpu'} onClick={() => setSort('cpu')} width="w-[44px]" />
                <span className="w-[30px]" />
              </span>
            }
          >
            Rodando agora
          </Heading>
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            {!apps ? (
              <Loading text="Medindo…" />
            ) : !apps.length ? (
              <p className="px-1.5 py-1 text-[11.5px] text-white/40">Nenhum app rodando fora do Windows.</p>
            ) : (
              apps.map((app) => (
                <RunningRow key={app.key} app={app} icon={app.icon ? icons.get(app.icon) : undefined} killing={killing.has(app.key)} onKill={kill} />
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <p className="mb-1 flex h-5 shrink-0 items-center justify-between gap-2 px-1 text-[11.5px] font-semibold text-white/60">
      <span className="truncate">{children}</span>
      {right}
    </p>
  )
}

function Loading({ text = 'Lendo…' }: { text?: string }) {
  return (
    <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/40">
      <LoaderCircle size={13} className="animate-spin" /> {text}
    </p>
  )
}

// Ícone do app; enquanto não chega (ou sem ícone), um quadradinho com o ícone de janela
function AppIcon({ src, size = 20 }: { src: string | undefined; size?: number }) {
  if (src) return <img src={src} alt="" width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />
  return (
    <span className="grid shrink-0 place-items-center rounded-md bg-white/[0.07] text-white/35" style={{ width: size, height: size }}>
      <AppWindow size={Math.round(size * 0.55)} />
    </span>
  )
}

interface StartupRowProps {
  item: StartupItem
  icon: string | undefined
  /** estado pedido, esperando o host confirmar */
  pending?: boolean
  onToggle: (id: string, on: boolean) => void
}

// Item da inicialização: editável = a linha inteira liga/desliga; notch = cadeado; admin = só mostra o estado
function StartupRow({ item, icon, pending, onToggle }: StartupRowProps) {
  const on = pending ?? item.enabled
  const detail = [SOURCE_LABEL[item.source], item.detail].filter(Boolean).join(' · ')
  // Uma linha só (cabem mais itens sem rolar): nome e, ao lado, a origem
  const body = (
    <>
      <AppIcon src={icon} size={18} />
      <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
        <span className={`min-w-0 max-w-full truncate text-[12px] font-medium ${on ? 'text-white/90' : 'text-white/55'}`}>{item.name}</span>
        <span className="min-w-0 flex-1 shrink-[100] truncate text-[10.5px] text-white/30">{detail}</span>
      </span>
    </>
  )

  if (item.editable) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        disabled={pending !== undefined}
        onClick={() => onToggle(item.id, !on)}
        title={`${item.name} (${detail}): ${on ? "abre com o Windows, clique para desligar" : "não abre com o Windows, clique para ligar"}`}
        className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[3px] text-left transition enabled:hover:bg-white/[0.05] disabled:cursor-default"
      >
        {body}
        {pending !== undefined ? <LoaderCircle size={14} className="mr-2.5 shrink-0 animate-spin text-white/45" /> : <Switch on={on} />}
      </button>
    )
  }

  return (
    <div
      className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-[3px]"
      title={item.locked ? "O notch não desliga por aqui" : `${item.name} (${detail}): precisa de admin para mudar`}
    >
      {body}
      {item.locked ? (
        <span className="flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-white/45">
          <Lock size={11} />
          sempre
        </span>
      ) : (
        <span className={`shrink-0 text-[10.5px] font-medium ${on ? 'text-emerald-300/80' : 'text-white/35'}`}>{on ? 'ligado' : 'desligado'}</span>
      )}
    </div>
  )
}

function SortButton({ label, active, onClick, width }: { label: string; active: boolean; onClick: () => void; width: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Ordenar por ${label}`}
      className={`flex h-5 ${width} items-center justify-end gap-0.5 rounded-full pr-1 text-[10.5px] font-semibold transition ${
        active ? 'text-white/85' : 'text-white/35 hover:text-white/70'
      }`}
    >
      {active && <ArrowDown size={10} />}
      {label}
    </button>
  )
}

interface RunningRowProps {
  app: RunningApp
  icon: string | undefined
  killing: boolean
  onKill: (key: string) => void
}

// App rodando: nome, janela ou segundo plano, RAM, CPU e Encerrar (com confirmação)
function RunningRow({ app, icon, killing, onKill }: RunningRowProps) {
  const [confirm, setConfirm] = useState(false)
  useEffect(() => {
    if (!confirm) return
    const timer = window.setTimeout(() => setConfirm(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirm])

  const detail = [app.window ? 'com janela' : 'só em segundo plano', app.count > 1 ? `${app.count} processos` : null].filter(Boolean).join(' · ')
  const busy = killing || app.closing

  // Uma linha só: nome e, ao lado, "segundo plano" quando não tem janela
  return (
    <div className={`relative flex w-full items-center gap-2.5 rounded-xl px-1.5 py-px transition hover:bg-white/[0.04] ${busy ? 'opacity-50' : ''}`}>
      <AppIcon src={icon} size={18} />
      <span className="flex min-w-0 flex-1 items-baseline gap-1.5" title={`${app.name} · ${detail}`}>
        <span className="min-w-0 max-w-full truncate text-[12px] font-medium text-white/90">{app.name}</span>
        <span className="min-w-0 flex-1 shrink-[100] truncate text-[10.5px] text-white/30">{busy ? 'encerrando…' : app.window ? '' : 'segundo plano'}</span>
      </span>
      <span className="w-[54px] shrink-0 text-right text-[11.5px] font-medium text-white/80 tabular-nums">{formatRam(app.ramMb)}</span>
      <span className={`w-[40px] shrink-0 text-right text-[11.5px] font-medium tabular-nums ${app.cpu >= 25 ? 'text-amber-200' : 'text-white/60'}`}>
        {formatCpu(app.cpu)}
      </span>
      <span className="flex w-[30px] shrink-0 justify-end">
        {app.protected ? (
          <span className="grid size-6 place-items-center text-white/25" title="Protegido: não encerra por aqui">
            <ShieldCheck size={13} />
          </span>
        ) : busy ? (
          <LoaderCircle size={13} className="mr-1.5 animate-spin text-white/45" />
        ) : confirm ? (
          // Confirmação por cima da linha: o host força o fechamento 4 s depois (mesmo com "salvar alterações?" aberto)
          <button
            type="button"
            onClick={() => {
              setConfirm(false)
              onKill(app.key)
            }}
            title={`Encerrar ${app.name} agora`}
            className="absolute inset-y-px right-1 left-8 flex items-center rounded-full bg-red-500/90 px-2.5 text-left text-[10.5px] font-semibold text-white transition hover:bg-red-500"
          >
            <span className="truncate">Encerrar? Se ele pedir pra salvar, fecha sem salvar em 4 s</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirm(true)}
            title={`Encerrar ${app.name}`}
            className="grid size-6 place-items-center rounded-full text-white/35 transition hover:bg-red-400/15 hover:text-red-300"
          >
            <X size={13} />
          </button>
        )}
      </span>
    </div>
  )
}
