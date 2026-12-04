import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pin, PinOff, Plus, X } from 'lucide-react'
import { DOCK_MENU_MAX_WINDOWS, type DockApp } from '../lib/dock'
import type { DockApi } from '../hooks/use-dock'

const CONFIRM_MS = 3000 // o segundo clique para fechar vale por este tempo

interface DockAppMenuProps {
  app: DockApp
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  actions: DockApi['actions']
  /** fecha o menu (depois de qualquer ação) */
  onDone: () => void
}

// Menu do botão direito num app do dock: janelas (clique foca), nova janela, fixar/desafixar e fechar (em dois passos)
export function DockAppMenu({ app, icons, actions, onDone }: DockAppMenuProps) {
  // o que espera o segundo clique: id da janela ou 'all'
  const [confirm, setConfirm] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const ask = (what: string) => {
    window.clearTimeout(timer.current)
    setConfirm(what)
    timer.current = window.setTimeout(() => setConfirm(null), CONFIRM_MS)
  }
  const icon = app.icon ? icons.get(app.icon) : undefined
  const shown = app.windows.slice(0, DOCK_MENU_MAX_WINDOWS)
  const extra = app.windows.length - shown.length

  return (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className="flex h-[30px] shrink-0 items-center gap-2 px-1.5">
        {icon ? <img src={icon} alt="" draggable={false} className="size-[18px] object-contain" /> : <span className="grid size-[18px] place-items-center rounded bg-white/10 text-[10px] font-bold text-white/70">{app.name.slice(0, 1)}</span>}
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-white">{app.name}</span>
        <span className="shrink-0 text-[10.5px] text-white/40">{app.windows.length ? `${app.windows.length} ${app.windows.length === 1 ? 'janela' : 'janelas'}` : 'fechado'}</span>
      </div>

      {shown.map((w) => (
        <div key={w.id} className="flex h-7 shrink-0 items-center rounded-lg transition hover:bg-white/[0.07]">
          <button
            type="button"
            title={w.title}
            onClick={() => {
              actions.window(w.id, 'focus')
              onDone()
            }}
            className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-left"
          >
            <span className={`size-1.5 shrink-0 rounded-full ${w.flashing ? 'bg-amber-300' : w.minimized ? 'bg-white/20' : 'bg-white/60'}`} />
            <span className={`min-w-0 flex-1 truncate text-[12px] ${w.minimized ? 'text-white/50' : 'text-white/90'}`}>{w.title || app.name}</span>
          </button>
          {confirm === w.id ? (
            <button
              type="button"
              onClick={() => {
                actions.window(w.id, 'close')
                onDone()
              }}
              className="mr-1 h-6 shrink-0 rounded-full bg-rose-500/25 px-2 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-500/40"
            >
              Fechar?
            </button>
          ) : (
            <button type="button" title="Fechar esta janela" aria-label="Fechar esta janela" onClick={() => ask(w.id)} className="mr-1 grid size-6 shrink-0 place-items-center rounded-full text-white/40 transition hover:bg-rose-500/20 hover:text-rose-300">
              <X size={12} />
            </button>
          )}
        </div>
      ))}
      {extra > 0 && <p className="h-3 shrink-0 px-2 text-[10.5px] leading-3 text-white/40">e mais {extra} {extra === 1 ? 'janela' : 'janelas'}</p>}

      <div className="mt-auto grid shrink-0 grid-cols-2 gap-1">
        <Chip
          icon={<Plus size={13} />}
          label="Nova janela"
          disabled={!app.launchable}
          title={app.launchable ? undefined : 'Este app não tem entrada no Menu Iniciar'}
          onClick={() => {
            actions.launch(app.key)
            onDone()
          }}
        />
        <Chip
          icon={app.pinned ? <PinOff size={13} /> : <Pin size={13} />}
          label={app.pinned ? 'Desafixar' : 'Fixar'}
          disabled={!app.pinned && !app.launchable}
          title={!app.pinned && !app.launchable ? 'Só dá para fixar apps do Menu Iniciar' : undefined}
          onClick={() => {
            actions.pin(app.key, !app.pinned)
            onDone()
          }}
        />
        {app.windows.length > 0 && (
          <Chip
            danger
            icon={<X size={13} />}
            label={confirm === 'all' ? 'Confirmar?' : app.windows.length > 1 ? 'Fechar todas' : 'Fechar janela'}
            active={confirm === 'all'}
            onClick={() => {
              if (confirm !== 'all') return ask('all')
              for (const w of app.windows) actions.window(w.id, 'close')
              onDone()
            }}
          />
        )}
      </div>
    </div>
  )
}

function Chip({ icon, label, onClick, disabled, title, danger, active }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; title?: string; danger?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={`flex h-[30px] items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold transition enabled:active:scale-95 disabled:opacity-40 ${
        active ? 'bg-rose-500/30 text-rose-100' : danger ? 'bg-white/[0.07] text-rose-300 hover:bg-rose-500/20' : 'bg-white/[0.07] text-white/85 hover:bg-white/[0.14] hover:text-white'
      }`}
    >
      {icon}
      {label}
    </button>
  )
}
