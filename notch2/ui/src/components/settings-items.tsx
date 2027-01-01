import { useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Check, Layers, Minus, RotateCcw, Undo2 } from 'lucide-react'
import { FixedItemChip, ItemChip } from './item-chip'
import { SettingsTabs, type SettingsPageProps } from './settings-parts'
import { SurfacePreview } from './surface-preview'
import { CapabilitiesContext, useCan, useDockWindow } from '../hooks/use-capabilities'
import { ModulesContext } from '../hooks/use-modules'
import { useProfiles } from '../hooks/use-profiles'
import { can as hasCapability } from '../lib/capabilities'
import { PIN_DRAG_CLICK_GUARD_MS } from '../lib/dock'
import { onSurfaceEvent } from '../lib/surface-docs'
import { ITEM_SETTING, PLACE_LABEL, applyDrop, applyPlace, availability, placeOf, placesFor, rowItems, rowsOfMode, shiftRow, shiftWithin, sourceOf, suppressedBy, toggleChip, type Lock, type Row } from '../lib/item-edit'
import { dropAt, farEnough, type RowGeometry } from '../lib/item-drag'
import { MODULES } from '../lib/modules'
import { TEMPLATE_LABEL, UNDO_MS, applyPatch, inversePatch, profilePatch, type ProfilePatch, type TemplateId } from '../lib/profiles'
import { PROFILE_ICONS, activeProfile } from '../lib/profile-set'
import type { SettingsPage } from '../lib/settings-pages'
import { SURFACE_ITEMS, type ItemId } from '../lib/surface-items'
import type { Layout, LayoutMode, NotchSettings, PackSettings } from '../lib/settings'

// Perto da borda da lista (px) o arrasto rola a lista, e quanto rola a cada movimento do mouse
const EDGE_SCROLL = 22
const EDGE_STEP = 14
// Altura de cada item do menu da ficha e a margem dele (px), para saber se o menu cabe embaixo da ficha
const MENU_ROW_H = 25
const MENU_PAD = 10
const ROW_LABEL: Record<Row, string> = { notch: 'Notch', dock: 'Dock', out: 'Fora' }
const FIXED_DETAIL = 'Sempre à vista, não se escondem: aviso de câmera e microfone em uso, "Tela vista" pelo celular, contagem do foco, controle do Modo Jogo e área de trabalho atual (com duas ou mais)'
const MODE_BUTTONS: { layout: LayoutMode; label: string }[] = [
  { layout: 'notch', label: 'Só notch' },
  { layout: 'dock', label: 'Só dock' },
  { layout: 'both', label: 'Os dois' },
]

interface DragState {
  id: ItemId
  dx: number
  dy: number
  over: { row: Row; before: ItemId | null } | null
}
interface Press {
  pointer: number
  x: number
  y: number
  id: ItemId
  row: Row
  started: boolean
  cancelled: boolean
  geometry: RowGeometry[]
  scroller: HTMLElement | null
  scrollStart: number
}
interface MenuState {
  id: ItemId
  row: Row
  left: number
  top: number
}

const lockText = (lock: Lock, label: string, packs: PackSettings): string => {
  if (lock.kind === 'module') return `${label}: o módulo ${MODULES.find((m) => m.id === lock.module)?.label ?? lock.module} está desligado (Geral › Módulos)`
  if (lock.cap === 'fps' && !packs.games) return `${label}: o pacote Jogos está desligado (Ajustes › Geral)`
  return lock.cap === 'fps' ? `${label}: sem a leitura de FPS neste Windows` : `${label}: este computador não tem este recurso`
}
const suppressText = (by: 'status' | 'time'): string => (by === 'status' ? 'Escondida: os ícones de status já mostram a bateria' : 'Escondida: a data só aparece junto da hora')

// Ajustes › Aparência › O que aparece: uma tela só para escolher o que o notch e o dock mostram em repouso. Em cima a prévia (os mesmos desenhos de verdade, com dados de exemplo),
// depois os modos, o perfil ligado (leva à aba Perfis; sem perfis no host, o botão Mínimo) e o Padrão, e as fichas por linha (Notch, Dock e Fora). Clicar na ficha liga ou desliga ali; arrastar muda a ordem ou leva para outra linha; o ⋯ abre o menu
// (Notch, Dock, Nos dois, Nenhum). Tudo salva na hora; a regra de onde cada item vive (e em qual chave) é de lib/item-edit.ts
export function SettingsItems({ settings, onChange, onNavigate, onTyping }: SettingsPageProps & { onNavigate: (page: SettingsPage) => void; onTyping?: (typing: boolean) => void }) {
  const canDock = useCan('dock')
  const canBoth = useDockWindow()
  const canProfiles = useCan('profiles')
  const current = activeProfile(useProfiles().profiles)
  const ProfileIcon = current ? PROFILE_ICONS[current.icon].icon : Layers
  const profileId = settings.profile ?? ''
  const capabilities = useContext(CapabilitiesContext)
  const active = useContext(ModulesContext)
  const avail = useMemo(() => availability((cap) => hasCapability(capabilities, cap), active), [capabilities, active])
  const source = sourceOf(settings)
  const rows = rowItems(source, avail)
  const shown = rowsOfMode(settings.layout)
  const fixedRow: Row = shown[0]

  const root = useRef<HTMLElement>(null)
  const press = useRef<Press | null>(null)
  const ignoreClick = useRef(false)
  const clickTimer = useRef<number | undefined>(undefined)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [undo, setUndo] = useState<{ label: string; inverse: ProfilePatch; profile: string } | null>(null)
  const undoTimer = useRef<number | undefined>(undefined)
  // O arrasto e o desfazer precisam dos ajustes de agora, não dos do desenho em que o ouvinte nasceu
  const latest = useRef({ settings, onChange, onTyping })
  useEffect(() => {
    latest.current = { settings, onChange, onTyping }
  })

  useEffect(
    () => () => {
      window.clearTimeout(clickTimer.current)
      window.clearTimeout(undoTimer.current)
      if (press.current?.started) latest.current.onTyping?.(false)
    },
    [],
  )

  const change = (next: NotchSettings) => {
    if (next !== settings) onChange(next)
  }
  const swallowClick = () => {
    ignoreClick.current = true
    window.clearTimeout(clickTimer.current)
    clickTimer.current = window.setTimeout(() => (ignoreClick.current = false), PIN_DRAG_CLICK_GUARD_MS)
  }
  const focusMain = useCallback((id: ItemId, row: Row) => {
    const doc = root.current?.ownerDocument ?? document
    window.setTimeout(() => doc.querySelector<HTMLElement>(`[data-item-row="${row}"] [data-item-main="${id}"]`)?.focus(), 0)
  }, [])

  // ---------- arrastar ----------
  const geometryNow = (): RowGeometry[] => {
    const out: RowGeometry[] = []
    root.current?.querySelectorAll<HTMLElement>('[data-item-row]').forEach((el) => {
      const r = el.getBoundingClientRect()
      const chips = [...el.querySelectorAll<HTMLElement>('[data-item-chip]')].map((c) => {
        const b = c.getBoundingClientRect()
        return { id: c.dataset.itemChip as ItemId, box: { x: b.x, y: b.y, w: b.width, h: b.height } }
      })
      out.push({ row: el.dataset.itemRow as Row, box: { x: r.x, y: r.y, w: r.width, h: r.height }, chips })
    })
    return out
  }
  const endDrag = useCallback(() => {
    setDrag(null)
    latest.current.onTyping?.(false)
  }, [])
  // Esc no meio do arrasto: a ficha volta e a soltura seguinte não faz nada (antes de qualquer outro tratamento do Esc)
  const dragging = drag !== null
  useEffect(() => {
    if (!dragging) return
    return onSurfaceEvent(
      'keydown',
      (event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        event.preventDefault()
        if (press.current) press.current.cancelled = true
        endDrag()
      },
      true,
    )
  }, [dragging, endDrag])
  // Esc com o menu aberto fecha só o menu
  const menuOpenId = menu?.id
  const menuOpenRow = menu?.row
  useEffect(() => {
    if (!menuOpenId || !menuOpenRow) return
    return onSurfaceEvent(
      'keydown',
      (event) => {
        if (event.key !== 'Escape') return
        event.stopPropagation()
        event.preventDefault()
        setMenu(null)
        focusMain(menuOpenId, menuOpenRow)
      },
      true,
    )
  }, [menuOpenId, menuOpenRow, focusMain])

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>, id: ItemId, row: Row) => {
    if (event.button !== 0 || avail.lock(id)) return
    const scroller = event.currentTarget.closest<HTMLElement>('[data-item-scroll]')
    press.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, id, row, started: false, cancelled: false, geometry: geometryNow(), scroller, scrollStart: scroller?.scrollTop ?? 0 }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const p = press.current
    if (!p || p.pointer !== event.pointerId || p.cancelled) return
    if (!p.started && !farEnough(event.clientX - p.x, event.clientY - p.y)) return
    if (!p.started) {
      p.started = true
      setMenu(null)
      onTyping?.(true)
    }
    // A lista é curta: perto da borda de cima ou de baixo ela rola, para a ficha chegar a uma linha que está fora da vista
    const sc = p.scroller
    if (sc) {
      const box = sc.getBoundingClientRect()
      if (event.clientY < box.top + EDGE_SCROLL) sc.scrollTop -= EDGE_STEP
      else if (event.clientY > box.bottom - EDGE_SCROLL) sc.scrollTop += EDGE_STEP
    }
    p.geometry = geometryNow()
    // a ficha acompanha o mouse mesmo depois de a lista rolar
    const dx = event.clientX - p.x
    const dy = event.clientY - p.y + ((sc?.scrollTop ?? 0) - p.scrollStart)
    setDrag({ id: p.id, dx, dy, over: dropAt(p.geometry, p.id, event.clientX, event.clientY) })
  }
  const finish = (event: PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const p = press.current
    if (!p || p.pointer !== event.pointerId) return
    press.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    if (!p.started) {
      // soltou fora do botão (a captura faria o clique cair nele): não é clique
      const r = event.currentTarget.getBoundingClientRect()
      if (!commit || event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) swallowClick()
      return
    }
    swallowClick()
    if (p.cancelled) return
    const over = commit ? dropAt(geometryNow(), p.id, event.clientX, event.clientY) : null
    endDrag()
    if (over) change(applyDrop(settings, { id: p.id, from: p.row, to: over.row, before: over.before }))
  }

  // ---------- teclado ----------
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: ItemId, row: Row) => {
    const arrow = event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown'
    if (!arrow || avail.lock(id)) return
    if (event.altKey) {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (row === 'out') return
        const next = shiftWithin(settings, row, id, event.key === 'ArrowLeft' ? -1 : 1, rows[row])
        if (next !== settings) {
          change(next)
          focusMain(id, row)
        }
        return
      }
      const to = shown[shown.indexOf(row) + (event.key === 'ArrowUp' ? -1 : 1)]
      const next = shiftRow(settings, id, row, event.key === 'ArrowUp' ? -1 : 1)
      if (next !== settings && to) {
        change(next)
        focusMain(id, to)
      }
      return
    }
    // sem Alt: anda o foco entre as fichas (← → na linha, ↑ ↓ entre linhas)
    const mains = [...(root.current?.querySelectorAll<HTMLElement>('[data-item-main]') ?? [])]
    const at = mains.indexOf(event.currentTarget)
    if (at < 0) return
    const target = mains[at + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1)]
    if (!target) return
    event.preventDefault()
    event.stopPropagation()
    target.focus()
  }

  // ---------- menu da ficha ----------
  const openMenu = (button: HTMLButtonElement, id: ItemId, row: Row) => {
    const box = root.current?.getBoundingClientRect()
    if (!box) return
    const r = button.getBoundingClientRect()
    // O menu abre embaixo da ficha; se não cabe no painel, abre em cima dela (e nunca passa das bordas)
    const height = (placesFor(settings.layout, id).length + (id === 'time' ? 1 : 0)) * MENU_ROW_H + MENU_PAD
    const below = r.bottom - box.y + 2
    const top = below + height <= box.height - 4 ? below : Math.max(4, Math.min(r.y - box.y - height - 2, box.height - height - 4))
    setMenu((m) => (m?.id === id && m.row === row ? null : { id, row, left: Math.max(4, Math.min(r.x - box.x, box.width - 168)), top }))
  }
  const pickPlace = (id: ItemId, place: Parameters<typeof applyPlace>[2]) => {
    setMenu(null)
    change(applyPlace(settings, id, place))
  }

  // ---------- modos, Mínimo e Padrão ----------
  const setLayout = (layout: LayoutMode) => {
    if (layout !== settings.layout) onChange({ ...settings, layout })
  }
  const runTemplate = (id: TemplateId) => {
    const patch = profilePatch(id, settings)
    window.clearTimeout(undoTimer.current)
    setUndo({ label: TEMPLATE_LABEL[id], inverse: inversePatch(settings, patch), profile: profileId })
    undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS)
    onChange(applyPatch(settings, patch))
  }
  // o Desfazer é do perfil em que se clicou: com outro ligado ele some
  const undoShown = undo?.profile === profileId ? undo : null
  const undoTemplate = () => {
    if (!undoShown) return
    window.clearTimeout(undoTimer.current)
    onChange(applyPatch(settings, undoShown.inverse))
    setUndo(null)
  }

  const lockedChips = rows.out.filter((id) => avail.lock(id))
  const surfaceOf = (row: Row): Layout | null => (row === 'out' ? null : row)
  const modeOn = (layout: LayoutMode) => settings.layout === layout
  const modeOff = (layout: LayoutMode) => (layout === 'dock' && !canDock) || (layout === 'both' && !canBoth)

  return (
    <section ref={root} aria-label="O que aparece" className="card relative flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 py-2.5">
      <div className="flex shrink-0 items-center gap-2 px-1.5">
        <SettingsTabs page="items" onNavigate={onNavigate} />
        <p className="min-w-0 truncate text-[11px] font-medium text-white/45" title="Clique liga ou desliga · arraste para mudar a ordem ou de linha · ⋯ escolhe onde mostrar · Alt + setas pelo teclado · o Neko fica sempre no começo">
          Clique liga · arraste move · ⋯ escolhe onde · Alt + setas
        </p>
      </div>

      <div className="shrink-0 px-1.5">
        <SurfacePreview settings={settings} />
      </div>

      <div data-setting="items.profile" className="flex shrink-0 items-center gap-1.5 px-1.5">
        <div className="flex gap-0.5 rounded-full bg-white/[0.05] p-0.5">
          {MODE_BUTTONS.filter((b) => b.layout !== 'both' || canBoth || settings.layout === 'both').map(({ layout, label }) => (
            <button
              key={layout}
              type="button"
              aria-pressed={modeOn(layout)}
              disabled={modeOff(layout)}
              title={modeOff(layout) ? 'Indisponível neste computador' : undefined}
              onClick={() => setLayout(layout)}
              className={`h-6 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap transition focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none disabled:opacity-40 ${
                modeOn(layout) ? 'bg-white/[0.16] text-white' : 'text-white/45 enabled:hover:text-white/80'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {canProfiles ? (
          <button type="button" data-active-profile onClick={() => onNavigate('profiles')} className="flex h-6 min-w-0 items-center gap-1 rounded-full bg-white/[0.05] px-2.5 text-[12px] font-semibold text-white/60 transition hover:bg-white/[0.1] hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none" title={current ? `Perfil ligado: ${current.name}. Clique para trocar` : 'Guardar e trocar conjuntos de ajustes'}>
            <ProfileIcon size={12} className="shrink-0" />
            <span className="truncate">{current?.name ?? 'Perfis'}</span>
          </button>
        ) : (
          <button type="button" onClick={() => runTemplate('minimal')} className="flex h-6 items-center gap-1 rounded-full bg-white/[0.05] px-2.5 text-[12px] font-semibold text-white/60 transition hover:bg-white/[0.1] hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none" title="Notch no topo só com o Neko e a hora">
            <Minus size={12} />
            Mínimo
          </button>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {undoShown && (
            <button type="button" data-undo onClick={undoTemplate} className="flex h-6 items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 text-[12px] font-semibold text-emerald-200 transition hover:bg-emerald-400/25 focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none" title={`Voltar a como estava antes de ${undoShown.label}`}>
              <Undo2 size={12} />
              Desfazer {undoShown.label}
            </button>
          )}
          <button type="button" onClick={() => runTemplate('default')} className="flex h-6 items-center gap-1 rounded-full bg-white/[0.05] px-2.5 text-[12px] font-semibold text-white/60 transition hover:bg-white/[0.1] hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none" title="Itens e ordem de fábrica do modo atual">
            <RotateCcw size={12} />
            Padrão
          </button>
        </div>
      </div>

      <div data-item-scroll className="notch-nav notch-scroll flex min-h-0 flex-1 flex-col gap-1.5 overflow-x-hidden overflow-y-auto px-1.5">
        {shown.map((row) => (
          <div key={row} data-item-row={row} data-drop={drag?.over?.row === row || undefined} className="flex min-h-[30px] shrink-0 items-start gap-2 rounded-xl px-1 py-0.5 data-[drop=true]:bg-white/[0.06]">
            <span className="w-[38px] shrink-0 pt-[5px] text-[11px] font-semibold text-white/55">{ROW_LABEL[row]}</span>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {rows[row].length === 0 && row !== 'out' && <span className="pt-[5px] text-[11px] text-white/35">{row === 'notch' ? 'Nada ligado: o notch vira só a linha fina' : 'Nada ligado'}</span>}
              {rows[row].length === 0 && row === 'out' && <span className="pt-[5px] text-[11px] text-white/35">Tudo está ligado em algum lugar</span>}
              {rows[row].map((id) => {
                const def = SURFACE_ITEMS[id]
                const lock = avail.lock(id)
                const surface = surfaceOf(row)
                const by = surface ? suppressedBy(source, surface, id) : null
                return (
                  <ItemChip
                    key={id}
                    id={id}
                    label={def.label}
                    icon={def.icon}
                    on={row !== 'out'}
                    locked={lock ? lockText(lock, def.label, settings.packs) : null}
                    note={by ? suppressText(by) : null}
                    settingId={ITEM_SETTING[id]}
                    menuOpen={menu?.id === id && menu.row === row}
                    drag={drag?.id === id ? { dx: drag.dx, dy: drag.dy } : null}
                    dropBefore={drag?.over?.row === row && drag.over.before === id}
                    main={{
                      onPointerDown: (event) => onPointerDown(event, id, row),
                      onPointerMove,
                      onPointerUp: (event) => finish(event, true),
                      onPointerCancel: (event) => finish(event, false),
                      onKeyDown: (event) => onKeyDown(event, id, row),
                      onClick: () => {
                        if (ignoreClick.current) {
                          ignoreClick.current = false
                          return
                        }
                        if (!lock) change(toggleChip(settings, id, row))
                      },
                    }}
                    onMenu={(button) => openMenu(button, id, row)}
                  />
                )
              })}
              {row === fixedRow && <FixedItemChip label="Fixos" detail={FIXED_DETAIL} />}
            </div>
          </div>
        ))}
        {lockedChips.length > 0 && (
          <ul className="shrink-0 px-1 text-[10.5px] leading-snug text-amber-200/60" data-item-locks>
            {lockedChips.map((id) => {
              const lock = avail.lock(id)
              return lock ? <li key={id}>{lockText(lock, SURFACE_ITEMS[id].label, settings.packs)}</li> : null
            })}
          </ul>
        )}
      </div>

      {menu && (
        <>
          <div className="absolute inset-0 z-30" onPointerDown={() => setMenu(null)} />
          <div role="menu" aria-label={`Onde mostrar ${SURFACE_ITEMS[menu.id].label}`} data-item-menu={menu.id} className="absolute z-40 flex w-40 flex-col gap-px rounded-xl border border-white/15 bg-[color:var(--bg-mid,#14141a)] p-1 shadow-xl" style={{ left: menu.left, top: menu.top }}>
            {placesFor(settings.layout, menu.id).map((place) => {
              const current = placeOf(settings, menu.id) === place
              return (
                <button key={place} type="button" role="menuitemradio" aria-checked={current} autoFocus={current} onClick={() => pickPlace(menu.id, place)} className="flex h-6 items-center gap-1.5 rounded-lg px-2 text-left text-[12px] font-medium text-white/85 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none">
                  <span className="grid size-3 place-items-center text-emerald-300">{current && <Check size={12} />}</span>
                  {PLACE_LABEL[place]}
                </button>
              )
            })}
            {menu.id === 'time' && (
              <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={settings.closed.seconds}
                data-setting="closed.seconds"
                disabled={!settings.closed.time}
                onClick={() => onChange({ ...settings, closed: { ...settings.closed, seconds: !settings.closed.seconds } })}
                className="mt-0.5 flex h-6 items-center gap-1.5 rounded-lg border-t border-white/10 px-2 text-left text-[12px] font-medium text-white/85 transition hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none disabled:opacity-40"
                title="Mostra 14:48:07 em vez de 14:48. Na bateria e no Modo Jogo os segundos somem para gastar menos"
              >
                <span className="grid size-3 place-items-center text-emerald-300">{settings.closed.seconds && <Check size={12} />}</span>
                Segundos
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
