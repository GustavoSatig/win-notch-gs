import { useEffect, useMemo } from 'react'
import { Eye, X } from 'lucide-react'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { feedAppName, feedKeyName, groupByApp, itemTitle, pausedText, whenLabel, type NotifFeed, type NotifGroup } from '../lib/notif-feed'
import type { useNotifFeed } from '../hooks/use-notif-feed'

interface NotifFeedViewProps {
  /** a lista do host (null = ainda não chegou) */
  feed: NotifFeed | null
  /** só os apps com essa chave do dock (null = todos) */
  filter: string | null
  onClearFilter: () => void
  now: Date
  actions: Pick<ReturnType<typeof useNotifFeed>, 'hide' | 'hideApp' | 'restore' | 'open'>
  /** depois de abrir o app de uma notificação (fecha o painel) */
  onOpened: () => void
}

// Seção "Windows" dos Avisos: as notificações pendentes na Central do Windows, por app. Título e texto só existem nesta tela (memória):
// nada é guardado. "Dispensar" só esconde no notch; a Central do Windows continua com a notificação.
export function NotifFeedView({ feed, filter, onClearFilter, now, actions, onOpened }: NotifFeedViewProps) {
  const icons = useAppIcons()
  const groups = useMemo(() => (feed ? groupByApp(feed, filter) : []), [feed, filter])
  const paused = pausedText(feed)
  const filterName = feedKeyName(feed, filter)

  // Pede só os ícones que ainda não chegaram (o pedido repete se a interface recarregou)
  useEffect(() => {
    if (feed) requestAppIcons(feed.apps.map((app) => app.icon))
  }, [feed, icons])

  if (!feed) return <Centered>Lendo as notificações do Windows…</Centered>
  if (paused) return <Centered>{paused}</Centered>

  const footer = feed.hidden > 0 || feed.truncated
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {filter !== null && (
        <div className="mb-1 flex shrink-0 items-center gap-2 px-1.5 text-[11px] text-white/55">
          <span className="min-w-0 truncate">Só {filterName ?? 'este app'}</span>
          <button type="button" onClick={onClearFilter} className="flex h-5 shrink-0 items-center gap-1 rounded-full px-2 font-semibold text-white/70 transition hover:bg-white/10 hover:text-white">
            <X size={11} />
            Ver todas
          </button>
        </div>
      )}
      {groups.length === 0 ? (
        <Centered>{filter !== null ? 'Nenhuma notificação pendente deste app.' : 'Nenhuma notificação pendente no Windows.'}</Centered>
      ) : (
        <ul className="notch-scroll -mr-1.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1.5">
          {groups.map((group) => (
            <Group key={group.app.id} group={group} icon={group.app.icon ? icons.get(group.app.icon) : undefined} now={now} actions={actions} onOpened={onOpened} />
          ))}
        </ul>
      )}
      {footer && (
        <div className="mt-1 flex shrink-0 items-center gap-2 px-1.5 pt-1 text-[10.5px] text-white/40">
          {feed.truncated && <span className="min-w-0 truncate">Mostrando as {feed.items.length} mais novas</span>}
          <span className="flex-1" />
          {feed.hidden > 0 && (
            <button type="button" onClick={actions.restore} className="flex h-5 shrink-0 items-center gap-1 rounded-full px-2 font-semibold text-white/60 transition hover:bg-white/10 hover:text-white">
              <Eye size={11} />
              Mostrar ocultas ({feed.hidden})
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function Centered({ children }: { children: string }) {
  return <div className="grid flex-1 place-items-center px-6 text-center text-[11.5px] leading-snug text-white/40">{children}</div>
}

function Group({ group, icon, now, actions, onOpened }: { group: NotifGroup; icon: string | undefined; now: Date; actions: NotifFeedViewProps['actions']; onOpened: () => void }) {
  const name = feedAppName(group.app)
  return (
    <li>
      <div className="flex h-6 items-center gap-2 px-1.5">
        {icon ? (
          <img src={icon} alt="" draggable={false} className="size-4 shrink-0 object-contain" />
        ) : (
          <span className="grid size-4 shrink-0 place-items-center rounded bg-white/10 text-[9px] font-bold text-white/70">{name.slice(0, 1).toUpperCase()}</span>
        )}
        <span className="min-w-0 truncate text-[11.5px] font-semibold text-white/80" title={name}>
          {name}
        </span>
        <span className="shrink-0 rounded-full bg-white/10 px-1.5 text-[10px] font-semibold text-white/60 tabular-nums">{group.items.length}</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => actions.hideApp(group.app.id)}
          title="Esconder estas notificações do notch (continuam na Central do Windows)"
          className="h-5 shrink-0 rounded-full px-2 text-[10.5px] font-semibold text-white/45 transition hover:bg-white/10 hover:text-white"
        >
          Dispensar todas
        </button>
      </div>
      <ul className="space-y-0.5">
        {group.items.map((item) => (
          <li key={item.id} className="group flex items-start gap-1 rounded-xl transition hover:bg-white/[0.05]">
            <button
              type="button"
              onClick={() => {
                actions.open(item.app)
                onOpened()
              }}
              className="flex min-w-0 flex-1 items-start gap-2 rounded-xl px-1.5 py-1.5 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className={`block truncate text-[12px] font-medium ${item.title ? 'text-white/90' : 'text-white/45 italic'}`} title={item.title || undefined}>
                  {itemTitle(item)}
                </span>
                {item.body && (
                  <span className="mt-px line-clamp-2 text-[10.5px] leading-snug text-white/50" title={item.body}>
                    {item.body}
                  </span>
                )}
              </span>
              {item.at !== null && <span className="mt-0.5 w-[68px] shrink-0 text-right text-[10.5px] whitespace-nowrap text-white/35 tabular-nums">{whenLabel(item.at, now)}</span>}
            </button>
            <button
              type="button"
              aria-label="Dispensar esta notificação"
              title="Dispensar (esconde no notch; continua na Central do Windows)"
              onClick={() => actions.hide([item.id])}
              className="mt-1 mr-0.5 grid size-6 shrink-0 place-items-center rounded-full text-white/40 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-white/10 hover:text-white"
            >
              <X size={12} />
            </button>
          </li>
        ))}
      </ul>
    </li>
  )
}
