import { AppWindow, ChevronLeft, Cog, Gauge, LoaderCircle, ShieldCheck, Terminal, Zap } from 'lucide-react'
import { OptionRow, Switch } from './option-row'
import { useGameConfig } from '../hooks/use-game'
import type { GameApp, GameSettings } from '../lib/device'

// Tela de config do Modo Jogo: apps para fechar ao jogar + Turbo + WSL + FPS com anti-cheat (salva no config.json do notch)
export function GameConfigView({ images, onBack }: { images: ReadonlyMap<string, string>; onBack: () => void }) {
  const { config, save } = useGameConfig()

  const settings: GameSettings | null = config
    ? { closeApps: config.closeApps, killApps: config.killApps, stopWsl: config.stopWsl, avellTurbo: config.avellTurbo, anticheatPause: config.anticheatPause }
    : null
  const listOf = (app: GameApp) => (app.kind === 'window' ? 'closeApps' : 'killApps')
  const marked = (app: GameApp) => Boolean(settings?.[listOf(app)].includes(app.process))
  const toggleApp = (app: GameApp) => {
    if (!settings) return
    const key = listOf(app)
    const list = settings[key]
    save({ ...settings, [key]: list.includes(app.process) ? list.filter((p) => p !== app.process) : [...list, app.process] })
  }
  const count = settings ? settings.closeApps.length + settings.killApps.length : 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[12px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
        >
          <ChevronLeft size={15} />
          Modo Jogo
        </button>
        <span className="text-[11.5px] text-white/40">o que acontece quando você liga</span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[1.45fr_1fr] gap-3">
        <section className="card flex min-h-0 min-w-0 flex-col py-3">
          <p className="mb-1.5 flex items-center justify-between px-1 text-[11.5px] font-semibold text-white/60">
            Fechar ao jogar
            <span className="font-medium text-white/35 tabular-nums">{count ? `${count} marcado${count > 1 ? 's' : ''}` : 'nenhum'}</span>
          </p>
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            {!config ? (
              <p className="flex items-center gap-2 px-1 py-2 text-[12px] text-white/40">
                <LoaderCircle size={14} className="animate-spin" /> Lendo os apps abertos…
              </p>
            ) : config.apps.length === 0 ? (
              <p className="px-1 py-2 text-[12px] text-white/40">Nenhum app aberto que dê para fechar.</p>
            ) : (
              config.apps.map((app) => <AppRow key={app.process} app={app} on={marked(app)} images={images} onToggle={() => toggleApp(app)} />)
            )}
          </div>
        </section>

        <section className="card flex min-h-0 min-w-0 flex-col gap-1 py-3">
          {config?.hasAvell !== false && (
            <OptionRow
              icon={<Zap size={15} />}
              label="Avell em Turbo"
              detail="Volta para Balance ao sair"
              on={Boolean(settings?.avellTurbo)}
              disabled={!settings}
              onToggle={() => settings && save({ ...settings, avellTurbo: !settings.avellTurbo })}
            />
          )}
          <OptionRow
            icon={<Terminal size={15} />}
            label="Desligar o WSL"
            detail="Libera RAM (o Docker para junto)"
            on={Boolean(settings?.stopWsl)}
            disabled={!settings}
            onToggle={() => settings && save({ ...settings, stopWsl: !settings.stopWsl })}
          />
          <OptionRow
            icon={<Gauge size={15} />}
            label="Pausar FPS com anti-cheat"
            detail="Com FACEIT ou GC aberto"
            on={Boolean(settings?.anticheatPause)}
            disabled={!settings}
            onToggle={() => settings && save({ ...settings, anticheatPause: !settings.anticheatPause })}
          />
          <p className="mt-auto flex gap-1.5 px-1 text-[10.5px] leading-snug text-white/35">
            <ShieldCheck size={13} className="mt-px shrink-0" />
            Steam, Discord, FACEIT, GC, Spotify, Razer, NVIDIA{config?.hasAvell === false ? '' : ', Avell'} e terminais nunca fecham.
          </p>
        </section>
      </div>
    </div>
  )
}

function AppRow({ app, on, images, onToggle }: { app: GameApp; on: boolean; images: ReadonlyMap<string, string>; onToggle: () => void }) {
  const icon = app.icon ? images.get(app.icon) : undefined
  const detail = [app.kind === 'background' ? 'segundo plano' : null, app.running ? null : 'não está aberto'].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="flex w-full items-center gap-2.5 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-white/[0.05]"
    >
      <span className="grid size-[22px] shrink-0 place-items-center text-white/40">
        {icon ? (
          <img src={icon} alt="" className="size-full object-contain" draggable={false} />
        ) : app.kind === 'background' ? (
          <Cog size={16} />
        ) : (
          <AppWindow size={16} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-[12.5px] font-medium ${app.running ? 'text-white/90' : 'text-white/50'}`}>{app.name}</span>
        {detail && <span className="block truncate text-[10.5px] text-white/35">{detail}</span>}
      </span>
      <Switch on={on} />
    </button>
  )
}
