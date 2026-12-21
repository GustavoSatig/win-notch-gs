import { useEffect, useMemo } from 'react'
import { AppWindow, ChevronDown, ChevronLeft, ChevronUp, LoaderCircle, Plus, X } from 'lucide-react'
import { useApps } from '../hooks/use-apps'
import { GAME_OPEN_MAX, gameOpenSuggestions, pickableApps, type GameConfigState } from '../lib/game-apps'
import type { GameOpenApp } from '../lib/device'

const ICON_BTN = 'grid size-5 shrink-0 place-items-center rounded-full text-white/60 transition enabled:hover:bg-white/[0.14] enabled:hover:text-white disabled:opacity-30'
const PILL = 'flex h-6 items-center gap-1 rounded-full bg-white/[0.08] px-2.5 text-[11px] font-semibold text-white/85 transition enabled:hover:bg-white/[0.16] enabled:active:scale-[0.97] disabled:opacity-35'

interface GameOpenListProps {
  config: GameConfigState
  /** escolhendo um app da lista do Iniciar (o Esc volta para a lista) */
  picking: boolean
  onPicking: (picking: boolean) => void
  /** a lista nova, na ordem; já vai para o host */
  onChange: (next: GameOpenApp[]) => void
}

// Modo Jogo › "Abrir ao ligar": os apps do Iniciar que abrem depois do Turbo, na ordem. Cada mudança salva na hora.
export function GameOpenList({ config, picking, onPicking, onChange }: GameOpenListProps) {
  const { apps, icons, actions } = useApps()
  const watch = actions.watch
  const requestIcons = actions.icons
  useEffect(() => {
    watch(true) // precisa da lista do Menu Iniciar (nome, ícone e AppID)
    return () => watch(false)
  }, [watch])

  const list = config.openApps
  const chosen = useMemo(() => list.map((a) => a.id), [list])
  const byId = useMemo(() => new Map(apps.map((a) => [a.id, a])), [apps])
  const suggestions = useMemo(() => gameOpenSuggestions(apps, chosen, config.openBlocked), [apps, chosen, config.openBlocked])
  const pickable = useMemo(() => (picking ? pickableApps(apps, chosen, config.openBlocked) : []), [picking, apps, chosen, config.openBlocked])
  const full = list.length >= GAME_OPEN_MAX

  useEffect(() => {
    requestIcons([...list.map((a) => byId.get(a.id)?.icon ?? null), ...suggestions.map((a) => a.icon)])
  }, [requestIcons, list, byId, suggestions])

  const add = (id: string, name: string) => {
    if (full || chosen.includes(id)) return
    onChange([...list, { id, name, missing: false }])
    onPicking(false)
  }
  const move = (i: number, by: -1 | 1) => {
    const next = [...list]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    onChange(next)
  }
  const remove = (i: number) => onChange(list.filter((_, j) => j !== i))

  if (picking) {
    return (
      <div data-part="game-open-picker" className="flex flex-col gap-1">
        <div className="flex items-center gap-2 pb-0.5">
          <button type="button" onClick={() => onPicking(false)} className="flex h-6 items-center gap-0.5 rounded-full pr-2.5 pl-1 text-[11.5px] font-semibold text-white/75 transition hover:bg-white/10 hover:text-white">
            <ChevronLeft size={14} />
            Voltar
          </button>
          <span className="text-[11px] text-white/40">escolha um app do Menu Iniciar</span>
        </div>
        {apps.length === 0 ? (
          <p className="flex items-center gap-2 px-1 py-1.5 text-[12px] text-white/40">
            <LoaderCircle size={14} className="animate-spin" /> Lendo o Menu Iniciar…
          </p>
        ) : pickable.length === 0 ? (
          <p className="px-1 py-1.5 text-[12px] text-white/40">Não sobrou nenhum app do Menu Iniciar para escolher.</p>
        ) : (
          <ul className="flex flex-col gap-px">
            {pickable.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  data-part="game-open-option"
                  onClick={() => add(a.id, a.name)}
                  className="flex h-7 w-full items-center rounded-lg px-2 text-left text-[12px] text-white/80 transition hover:bg-white/[0.1] hover:text-white"
                >
                  <span className="min-w-0 truncate">{a.name}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <div data-part="game-open" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5 px-0.5">
        {suggestions.length > 0 && (
          <>
            <span className="text-[11px] text-white/40">Sugeridos</span>
            {suggestions.map((a) => (
              <button key={a.id} type="button" data-part="game-open-suggest" disabled={full} onClick={() => add(a.id, a.name)} className={PILL}>
                <Plus size={12} />
                {a.name}
              </button>
            ))}
          </>
        )}
        <button type="button" data-part="game-open-pick" disabled={full} onClick={() => onPicking(true)} className={`${PILL} ${suggestions.length > 0 ? '' : '-ml-0.5'}`}>
          <Plus size={12} />
          Escolher outro app
        </button>
        {full && <span className="text-[11px] text-white/45">Até {GAME_OPEN_MAX} apps</span>}
      </div>

      {list.length === 0 ? (
        <p data-part="game-open-empty" className="px-1 py-1 text-[12px] text-white/40">
          Nenhum app para abrir. Escolha os que o Modo Jogo abre depois de ligar.
        </p>
      ) : (
        <ol className="flex flex-col gap-0.5">
          {list.map((item, i) => {
            const start = byId.get(item.id)
            const icon = start ? icons.get(start.icon) : undefined
            return (
              <li key={item.id} data-part="game-open-row" data-id={item.id} className="flex items-center gap-2.5 rounded-xl px-1.5 py-1.5">
                <span className="w-3 shrink-0 text-center text-[10.5px] text-white/35 tabular-nums">{i + 1}</span>
                <span className="grid size-[22px] shrink-0 place-items-center text-white/40">
                  {icon ? <img src={icon} alt="" className="size-full object-contain" draggable={false} /> : <AppWindow size={16} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[12.5px] font-medium ${item.missing ? 'text-white/50' : 'text-white/90'}`}>{item.name}</span>
                  {item.missing && <span className="block truncate text-[10.5px] text-white/35">não está no Iniciar</span>}
                </span>
                <button type="button" aria-label="Subir" disabled={i === 0} className={ICON_BTN} onClick={() => move(i, -1)}>
                  <ChevronUp size={13} />
                </button>
                <button type="button" aria-label="Descer" disabled={i === list.length - 1} className={ICON_BTN} onClick={() => move(i, 1)}>
                  <ChevronDown size={13} />
                </button>
                <button type="button" aria-label="Tirar da lista" className={`${ICON_BTN} hover:text-rose-300`} onClick={() => remove(i)}>
                  <X size={13} />
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
