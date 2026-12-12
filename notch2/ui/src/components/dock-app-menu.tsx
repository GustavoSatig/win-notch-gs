import { Bell, Pin, PinOff, Plus, X } from 'lucide-react'
import { DOCK_MENU_MAX_WINDOWS, type DockApp, type DockJumpItem } from '../lib/dock'
import { confirmLabel } from '../lib/menu-confirm'
import { useConfirm } from '../hooks/use-confirm'
import type { DockApi } from '../hooks/use-dock'
import { MenuHeader, MenuRow } from './menu-parts'

interface DockAppMenuProps {
  app: DockApp
  /** ícones 'app:*' já recebidos */
  icons: ReadonlyMap<string, string>
  actions: DockApi['actions']
  /** fecha o menu (depois de qualquer ação) */
  onDone: () => void
  /** notificações do Windows pendentes deste app (0 = sem botão) */
  toasts?: number
  /** abre os Avisos na seção Windows, só com as notificações deste app */
  onNotifications?: () => void
  /** recentes do app (jump list), já limitados ao que cabe no menu; vazio = sem a seção */
  jump?: DockJumpItem[]
}

// Menu do botão direito num app do dock: janelas (clique foca), recentes (clique abre o item com o app) e numa linha só Nova janela, Fixar/Desafixar e Fechar.
// Fechar (uma janela ou todas) pede o segundo clique em 4 s, como o menu de energia; sair do item, Esc ou o prazo cancelam
export function DockAppMenu({ app, icons, actions, onDone, toasts = 0, onNotifications, jump = [] }: DockAppMenuProps) {
  // o que espera o segundo clique: id da janela ou 'all'
  const confirm = useConfirm()
  const icon = app.icon ? icons.get(app.icon) : undefined
  const shown = app.windows.slice(0, DOCK_MENU_MAX_WINDOWS)
  const extra = app.windows.length - shown.length
  const closeLabel = app.windows.length > 1 ? 'Fechar todas' : 'Fechar janela'

  return (
    <div data-menu="app" className="flex h-full flex-col gap-1 p-2">
      <MenuHeader
        icon={icon ? <img src={icon} alt="" draggable={false} className="size-[18px] object-contain" /> : <span className="grid size-[18px] place-items-center rounded bg-white/10 text-[10px] font-bold text-white/70">{app.name.slice(0, 1)}</span>}
        title={app.name}
        hint={app.windows.length ? `${app.windows.length} ${app.windows.length === 1 ? 'janela' : 'janelas'}` : 'fechado'}
        extra={
          toasts > 0 && onNotifications ? (
            <button
              type="button"
              title={`Notificações do Windows deste app (${toasts})`}
              onClick={() => {
                onNotifications()
                onDone()
              }}
              className="flex h-6 shrink-0 items-center gap-1 rounded-full bg-rose-500/20 px-2 text-[11px] font-semibold text-rose-100 transition hover:bg-rose-500/35"
            >
              <Bell size={11} />
              {toasts}
            </button>
          ) : undefined
        }
      />

      {shown.map((w) =>
        confirm.armedId === w.id ? (
          <MenuRow
            key={w.id}
            danger
            icon={<X size={13} />}
            label={confirmLabel('Fechar esta janela')}
            onClick={() => {
              actions.window(w.id, 'close')
              onDone()
            }}
            onPointerLeave={() => confirm.cancelIf(w.id)}
          />
        ) : (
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
            <button type="button" title="Fechar esta janela" aria-label="Fechar esta janela" onClick={() => confirm.press(w.id)} className="mr-1 grid size-6 shrink-0 place-items-center rounded-full text-white/40 transition hover:bg-red-500/20 hover:text-red-300">
              <X size={12} />
            </button>
          </div>
        ),
      )}
      {extra > 0 && <p className="h-3 shrink-0 px-2 text-[10.5px] leading-3 text-white/40">e mais {extra} {extra === 1 ? 'janela' : 'janelas'}</p>}

      {jump.length > 0 && (
        <>
          <p className="h-4 shrink-0 px-2 text-[10.5px] leading-4 text-white/40">Recentes</p>
          {jump.map((item) => {
            const jumpIcon = item.icon ? icons.get(item.icon) : undefined
            return (
              <MenuRow
                key={item.id}
                data-jump={item.id}
                title={item.name}
                icon={jumpIcon ? <img src={jumpIcon} alt="" draggable={false} className="size-4 object-contain" /> : <span className="size-4 rounded bg-white/10" />}
                label={item.name}
                onClick={() => {
                  actions.jumpOpen(app.key, item.id)
                  onDone()
                }}
              />
            )
          })}
        </>
      )}

      <div className={`mt-auto grid shrink-0 gap-1 ${app.windows.length ? 'grid-cols-3' : 'grid-cols-2'}`}>
        {confirm.armedId === 'all' ? (
          <MenuRow
            danger
            className="col-span-3 justify-center"
            icon={<X size={13} />}
            label={confirmLabel(closeLabel)}
            onClick={() => {
              for (const w of app.windows) actions.window(w.id, 'close')
              onDone()
            }}
            onPointerLeave={() => confirm.cancelIf('all')}
          />
        ) : (
          <>
            <MenuRow
              className="justify-center !gap-1.5 !px-1.5"
              icon={<Plus size={13} />}
              label="Nova janela"
              disabled={!app.launchable}
              title={app.launchable ? undefined : 'Este app não tem entrada no Menu Iniciar'}
              onClick={() => {
                actions.launch(app.key)
                onDone()
              }}
            />
            <MenuRow
              className="justify-center !gap-1.5 !px-1.5"
              icon={app.pinned ? <PinOff size={13} /> : <Pin size={13} />}
              label={app.pinned ? 'Desafixar' : 'Fixar'}
              disabled={!app.pinned && !app.launchable}
              title={!app.pinned && !app.launchable ? 'Só dá para fixar apps do Menu Iniciar' : undefined}
              onClick={() => {
                actions.pin(app.key, !app.pinned)
                onDone()
              }}
            />
            {app.windows.length > 0 && <MenuRow className="justify-center !gap-1.5 !px-1.5 !text-red-300 hover:!bg-red-500/20" icon={<X size={13} />} label={closeLabel} onClick={() => confirm.press('all')} />}
          </>
        )}
      </div>
    </div>
  )
}
