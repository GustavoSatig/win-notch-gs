import type { ReactNode } from 'react'
import { ChevronLeft, Container, ExternalLink, Globe, Layers, LoaderCircle, Play, RotateCw, ScrollText, Square } from 'lucide-react'
import { useDocker } from '../hooks/use-docker'
import { containerUrl, formatPorts, formatStatus, sortContainers, stateColor, translateAgo, type ContainerAction, type DockerContainer, type DockerState } from '../lib/docker'
import type { DeviceActions } from './device-panel'

interface DockerViewProps {
  actions: DeviceActions
  onBack: () => void
}

// Tela "Docker": containers (iniciar, parar, reiniciar e logs num terminal) à esquerda e imagens à direita
export function DockerView({ actions, onBack }: DockerViewProps) {
  const { state, act, logs, open } = useDocker()
  const running = state?.containers.filter((c) => c.state === 'running').length ?? 0
  const openDesktop = () => actions.launch('dockerDesktop')

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Docker
        </button>
        <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/40">{subtitle(state, running)}</span>
        {state?.desktop && (
          <button
            type="button"
            onClick={openDesktop}
            title="Abrir o Docker Desktop"
            className="flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold text-white/55 transition hover:bg-white/10 hover:text-white"
          >
            Docker Desktop
            <ExternalLink size={11} />
          </button>
        )}
      </div>

      {!state || state.loading ? (
        <section className="card flex min-h-0 flex-1 flex-col py-3">
          <p className="flex items-center gap-2 px-1.5 py-1 text-[11.5px] text-white/40">
            <LoaderCircle size={13} className="animate-spin" /> Conferindo o Docker…
          </p>
        </section>
      ) : !state.installed ? (
        <Notice title="Docker não instalado" text="Não achei o docker.exe neste note." />
      ) : !state.running ? (
        <Notice
          title={state.timedOut ? 'O Docker não respondeu' : 'Docker parado'}
          text={state.timedOut ? 'O engine pode estar iniciando. Tento de novo em alguns segundos.' : 'O engine não está rodando. Abra o Docker Desktop para ligar.'}
          detail={state.error}
          action={
            state.desktop && (
              <button
                type="button"
                onClick={openDesktop}
                className="flex h-7 items-center gap-1.5 rounded-full bg-white/90 px-3 text-[12px] font-semibold text-black transition hover:bg-white active:scale-95"
              >
                <Container size={13} />
                Abrir Docker Desktop
              </button>
            )
          }
        />
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] gap-3">
          <section className="card flex min-h-0 min-w-0 flex-col py-3">
            <Heading>Containers</Heading>
            <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
              {state.containers.length === 0 ? (
                <p className="px-1.5 py-1 text-[11.5px] text-white/40">Nenhum container.</p>
              ) : (
                sortContainers(state.containers).map((c) => (
                  <ContainerRow key={c.id} container={c} busy={state.busy.includes(c.id)} onAction={(a) => act(c.id, a)} onLogs={() => logs(c.id)} onOpen={(url) => open(c.id, url)} />
                ))
              )}
            </div>
          </section>
          <section className="card flex min-h-0 min-w-0 flex-col py-3">
            <Heading>Imagens</Heading>
            <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
              {state.images.length === 0 ? (
                <p className="px-1.5 py-1 text-[11.5px] text-white/40">Nenhuma imagem.</p>
              ) : (
                state.images.map((i) => (
                  <div key={`${i.id}:${i.repository}:${i.tag}`} className="flex items-center gap-2.5 rounded-xl px-1.5 py-[5px]" title={`${i.repository}:${i.tag} · ${i.id}`}>
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/40">
                      <Layers size={13} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-medium text-white/80">
                        {i.repository === '<none>' ? 'sem nome' : i.repository}
                        {i.tag && i.tag !== '<none>' && <span className="text-white/40">:{i.tag}</span>}
                      </span>
                      <span className="block truncate text-[10.5px] text-white/40">{translateAgo(i.created)}</span>
                    </span>
                    <span className="shrink-0 text-[11px] text-white/50 tabular-nums">{i.size}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function subtitle(state: DockerState | null, running: number) {
  if (!state || state.loading) return 'containers e imagens'
  if (!state.installed) return 'não instalado'
  if (!state.running) return state.timedOut ? 'sem resposta' : 'parado'
  const total = state.containers.length
  return [`${running} de ${total} rodando`, `${state.images.length} ${state.images.length === 1 ? 'imagem' : 'imagens'}`, state.version ? `engine ${state.version}` : null]
    .filter(Boolean)
    .join(' · ')
}

function Heading({ children }: { children: ReactNode }) {
  return <p className="mb-1 flex h-5 items-center px-1 text-[11.5px] font-semibold text-white/60">{children}</p>
}

function Notice({ title, text, detail, action }: { title: string; text: string; detail?: string | null; action?: ReactNode }) {
  return (
    <section className="card flex min-h-0 flex-1 flex-col items-center justify-center gap-2 py-3 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-white/[0.06] text-white/45">
        <Container size={19} />
      </span>
      <p className="text-[13px] font-semibold text-white/85">{title}</p>
      <p className="max-w-[420px] text-[11.5px] text-white/45">{text}</p>
      {detail && (
        <p className="max-w-[560px] truncate text-[10px] text-white/25" title={detail}>
          {detail}
        </p>
      )}
      {action}
    </section>
  )
}

interface ContainerRowProps {
  container: DockerContainer
  busy: boolean
  onAction: (a: ContainerAction) => void
  onLogs: () => void
  onOpen: (url: string) => void
}

// Container: o card inteiro abre a URL no navegador (só com porta publicada no host); ícones para abrir, logs, iniciar, parar e reiniciar
function ContainerRow({ container: c, busy, onAction, onLogs, onOpen }: ContainerRowProps) {
  const url = containerUrl(c.ports)
  const isRunning = c.state === 'running' || c.state === 'restarting' || c.state === 'paused'
  const ports = formatPorts(c.ports)
  const detail = [formatStatus(c), ports, c.image].filter(Boolean).join(' · ')
  return (
    <div
      role={url ? 'button' : undefined}
      tabIndex={url ? 0 : undefined}
      onClick={url ? () => onOpen(url) : undefined}
      onKeyDown={(event) => {
        if (url && event.key === 'Enter') onOpen(url)
      }}
      title={url ? `${c.name}: clique para abrir ${url} no navegador` : c.name}
      className={`group flex items-center gap-2.5 rounded-xl px-1.5 py-[5px] transition ${url ? 'cursor-pointer hover:bg-white/[0.05]' : ''}`}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ background: stateColor(c.state), boxShadow: c.state === 'running' ? `0 0 6px ${stateColor(c.state)}` : undefined }} />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12.5px] font-medium ${isRunning ? 'text-white' : 'text-white/60'}`}>{c.name}</span>
        <span className="block truncate text-[10.5px] text-white/40" title={detail}>
          {detail}
        </span>
      </span>
      {busy ? (
        <LoaderCircle size={14} className="mx-1.5 shrink-0 animate-spin text-white/50" />
      ) : (
        <span className="flex shrink-0 items-center gap-0.5">
          {isRunning ? (
            <>
              <RowButton title="Reiniciar" onClick={() => onAction('restart')}>
                <RotateCw size={12.5} />
              </RowButton>
              <RowButton title="Parar" onClick={() => onAction('stop')}>
                <Square size={11.5} />
              </RowButton>
            </>
          ) : (
            <RowButton title="Iniciar" onClick={() => onAction('start')}>
              <Play size={12.5} />
            </RowButton>
          )}
          {url && (
            <RowButton title={`Abrir ${url} no navegador`} onClick={() => onOpen(url)}>
              <Globe size={12.5} />
            </RowButton>
          )}
          <RowButton title="Logs ao vivo num terminal" onClick={onLogs}>
            <ScrollText size={12.5} />
          </RowButton>
        </span>
      )}
    </div>
  )
}

function RowButton({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={(event) => {
        event.stopPropagation()
        onClick()
      }}
      className="grid size-6 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
    >
      {children}
    </button>
  )
}
