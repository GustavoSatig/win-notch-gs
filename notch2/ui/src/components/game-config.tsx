import { useEffect, useState, type RefObject } from 'react'
import { AppWindow, ChevronLeft, Cog, Gamepad2, Gauge, Keyboard, LoaderCircle, ShieldCheck, Terminal, TriangleAlert, Zap } from 'lucide-react'
import { OptionRow, Switch } from './option-row'
import { GameOpenList } from './game-open-list'
import { useGameConfig } from '../hooks/use-game'
import { GAME_ASK_DETAIL, GAME_ASK_LABEL, GAME_HOTKEY_LABEL, gameHotkeyDetail, isCs2 } from '../lib/game-apps'
import type { GameApp, GameSettings } from '../lib/device'

type GameTab = 'close' | 'open'

// Tela de config do Modo Jogo: apps para fechar ao jogar e para abrir ao ligar + Turbo + WSL + FPS com anti-cheat (salva no config.json do notch).
// `escRef`: o Esc do painel chama isto antes de voltar; devolve true quando já resolveu (fechou a escolha de app)
export function GameConfigView({ images, onBack, escRef }: { images: ReadonlyMap<string, string>; onBack: () => void; escRef?: RefObject<(() => boolean) | null> }) {
  const { config, save } = useGameConfig()
  const [tab, setTab] = useState<GameTab>('close')
  const [picking, setPicking] = useState(false)
  const canOpenApps = config?.canOpenApps === true
  const showOpen = canOpenApps && tab === 'open'
  const choosing = showOpen && picking
  useEffect(() => {
    if (!escRef) return
    escRef.current = () => {
      if (!choosing) return false
      setPicking(false)
      return true
    }
    return () => {
      escRef.current = null
    }
  }, [escRef, choosing])

  const settings: GameSettings | null = config
    ? {
        closeApps: config.closeApps,
        killApps: config.killApps,
        stopWsl: config.stopWsl,
        avellTurbo: config.avellTurbo,
        anticheatPause: config.anticheatPause,
        ...(config.hotkey ? { hotkey: config.hotkey.on } : {}), // sem `hotkey` do host, o campo nem vai (o host mantém o salvo)
        ...(typeof config.askFaceit === 'boolean' ? { askFaceit: config.askFaceit } : {}), // idem para o cartão "Vai jogar?"
      }
    : null
  const hotkeyDetail = config?.hotkey ? gameHotkeyDetail(config.hotkey) : null
  // Com a linha "Perguntar ao abrir a FACEIT" são cinco: o atalho (sem conflito), o novo e o pé ficam mais enxutos para a coluna caber sem rolar no tamanho M
  const crowded = settings?.askFaceit !== undefined
  const listOf = (app: GameApp) => (app.kind === 'window' ? 'closeApps' : 'killApps')
  const marked = (app: GameApp) => Boolean(settings?.[listOf(app)].includes(app.process))
  const toggleApp = (app: GameApp) => {
    if (!settings) return
    const key = listOf(app)
    const list = settings[key]
    save({ ...settings, [key]: list.includes(app.process) ? list.filter((p) => p !== app.process) : [...list, app.process] })
  }
  const count = settings ? settings.closeApps.length + settings.killApps.length : 0
  const openCount = config?.openApps.length ?? 0
  const hasCs2 = Boolean(config?.openApps.some((a) => isCs2(a.id)))
  const selectTab = (next: GameTab) => {
    setTab(next)
    setPicking(false)
  }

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
        <section data-part="game-left" className="card flex min-h-0 min-w-0 flex-col py-3">
          {canOpenApps ? (
            <div role="tablist" className="mb-1.5 flex items-center gap-1">
              <TabPill active={tab === 'close'} onClick={() => selectTab('close')} label="Fechar ao jogar" count={count} />
              <TabPill active={tab === 'open'} onClick={() => selectTab('open')} label="Abrir ao ligar" count={openCount} />
            </div>
          ) : (
            <p className="mb-1.5 flex items-center justify-between px-1 text-[11.5px] font-semibold text-white/60">
              Fechar ao jogar
              <span className="font-medium text-white/35 tabular-nums">{count ? `${count} marcado${count > 1 ? 's' : ''}` : 'nenhum'}</span>
            </p>
          )}
          <div className="notch-scroll -mr-1.5 min-h-0 flex-1 overflow-y-auto pr-1.5">
            {config && showOpen ? (
              <GameOpenList config={config} picking={picking} onPicking={setPicking} onChange={(next) => settings && save(settings, next)} />
            ) : !config ? (
              <p className="flex items-center gap-2 px-1 py-2 text-[12px] text-white/40">
                <LoaderCircle size={14} className="animate-spin" /> Lendo os apps abertos…
              </p>
            ) : config.apps.length === 0 ? (
              <p className="px-1 py-2 text-[12px] text-white/40">Nenhum app aberto que dê para fechar.</p>
            ) : (
              config.apps.map((app) => <AppRow key={app.process} app={app} on={marked(app)} images={images} onToggle={() => toggleApp(app)} />)
            )}
          </div>
          {config && showOpen && (
            <div data-part="game-open-notes" className="mt-1.5 flex flex-col gap-1 text-[10.5px] leading-snug text-white/35">
              <p className="flex gap-1.5">
                <ShieldCheck size={13} className="mt-px shrink-0" />
                Abre na ordem{config.hasAvell === false ? '' : ', depois do Turbo'}. O que já estiver aberto fica como está. Anti-cheat não entra: a FACEIT liga o dela quando você clica em jogar.
              </p>
              {hasCs2 && (
                <p data-part="game-open-cs2" className="flex gap-1.5 text-amber-200/70">
                  <TriangleAlert size={13} className="mt-px shrink-0" />
                  Abrir o CS2 por aqui joga sem o anti-cheat da FACEIT.
                </p>
              )}
            </div>
          )}
        </section>

        {/* com a linha do atalho são quatro: menos respiro (snug) para caber sem rolar. Com a do cartão "Vai jogar?" são cinco: o atalho (sem conflito) e o cartão viram linhas compactas (a explicação vai na dica) e o pé encurta */}
        <section data-part="game-right" data-crowded={crowded || undefined} className={`card notch-scroll flex min-h-0 min-w-0 flex-col gap-1 overflow-y-auto ${crowded ? 'py-2.5' : 'py-3'}`}>
          {config?.hasAvell !== false && (
            <OptionRow
              icon={<Zap size={15} />}
              label="Avell em Turbo"
              detail="Volta para Balance ao sair"
              snug={hotkeyDetail !== null}
              on={Boolean(settings?.avellTurbo)}
              disabled={!settings}
              onToggle={() => settings && save({ ...settings, avellTurbo: !settings.avellTurbo })}
            />
          )}
          <OptionRow
            icon={<Terminal size={15} />}
            label="Desligar o WSL"
            detail="Libera RAM (o Docker para junto)"
            snug={hotkeyDetail !== null}
            on={Boolean(settings?.stopWsl)}
            disabled={!settings}
            onToggle={() => settings && save({ ...settings, stopWsl: !settings.stopWsl })}
          />
          <OptionRow
            icon={<Gauge size={15} />}
            label="Pausar FPS com anti-cheat"
            detail="Com FACEIT ou GC aberto"
            snug={hotkeyDetail !== null}
            on={Boolean(settings?.anticheatPause)}
            disabled={!settings}
            onToggle={() => settings && save({ ...settings, anticheatPause: !settings.anticheatPause })}
          />
          {settings && hotkeyDetail && (
            <div data-part="game-hotkey" data-hotkey-state={!settings.hotkey ? 'off' : config?.hotkey?.taken ? 'taken' : 'on'}>
              <OptionRow
                icon={<Keyboard size={15} />}
                label={GAME_HOTKEY_LABEL}
                detail={hotkeyDetail.text}
                warn={hotkeyDetail.warn}
                snug
                compact={crowded && !hotkeyDetail.warn}
                on={Boolean(settings.hotkey)}
                disabled={false}
                onToggle={() => save({ ...settings, hotkey: !settings.hotkey })}
              />
            </div>
          )}
          {settings && typeof settings.askFaceit === 'boolean' && (
            <div data-part="game-ask" data-ask-state={settings.askFaceit ? 'on' : 'off'}>
              <OptionRow
                icon={<Gamepad2 size={15} />}
                label={GAME_ASK_LABEL}
                detail={GAME_ASK_DETAIL}
                compact
                on={settings.askFaceit}
                disabled={false}
                onToggle={() => save({ ...settings, askFaceit: !settings.askFaceit })}
              />
            </div>
          )}
          <p className="mt-auto flex gap-1.5 px-1 text-[10.5px] leading-snug text-white/35">
            <ShieldCheck size={13} className="mt-px shrink-0" />
            {crowded ? 'Steam, Discord, FACEIT, GC e terminais nunca fecham.' : `Steam, Discord, FACEIT, GC, Spotify, Razer, NVIDIA${config?.hasAvell === false ? '' : ', Avell'} e terminais nunca fecham.`}
          </p>
        </section>
      </div>
    </div>
  )
}

function TabPill({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`flex h-6 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold transition ${active ? 'bg-white/[0.14] text-white' : 'text-white/50 hover:bg-white/[0.06] hover:text-white/80'}`}
    >
      {label}
      <span className="font-medium text-white/40 tabular-nums">· {count}</span>
    </button>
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
