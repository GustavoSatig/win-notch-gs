// Edição dos itens de repouso (Ajustes › Aparência › O que aparece): linhas da tela, ligar/desligar, mover e o menu da ficha.
// Funções puras (só import de lib): rodam também no node --test (tools/testes/itens-tela.test.mjs).
// Quem guarda cada coisa: itens com chave própria (closed.*, dock.tray/status/date) escrevem nelas; os outros, em `surfaceItems` (lib/surface-items.ts).
import type { Capability } from './capabilities'
import { SURFACE_ITEMS, itemBase, itemStates, moveItem, setItem, slotsFor, surfacesOf, type ItemId, type ItemSurface, type ItemsSource } from './surface-items'
import type { ClosedItems, ModuleId, NotchSettings } from './settings'
import type { SettingId } from './settings-pages'

/** Uma linha da tela: o notch, o dock ou "Fora" (o que existe no modo mas está desligado) */
export type Row = ItemSurface | 'out'
export type RowItems = Record<Row, ItemId[]>

export const sourceOf = (s: Pick<NotchSettings, 'layout' | 'closed' | 'dock' | 'surfaceItems'>): ItemsSource => ({ layout: s.layout, closed: s.closed, dock: s.dock, surfaceItems: s.surfaceItems })

/** As linhas que o modo mostra, na ordem da tela (o notch em cima, o dock embaixo, "Fora" por último) */
export const rowsOfMode = (layout: NotchSettings['layout']): Row[] => [...surfacesOf(layout), 'out']

/** Chave de `closed` de cada item (o Neko do notch usa `mascot`) */
const CLOSED_KEY: Partial<Record<ItemId, keyof ClosedItems>> = { neko: 'mascot', time: 'time', media: 'media', limit: 'limit', system: 'system', queue: 'queue', fps: 'fps', usage: 'usage', agents: 'agents', battery: 'battery' }
const DOCK_KEY = { trayIcons: 'tray', status: 'status', date: 'date' } as const

/** Por que a ficha está travada: o módulo desligado ou a capacidade que falta (a tela escreve o texto) */
export type Lock = { kind: 'module'; module: ModuleId } | { kind: 'cap'; cap: Capability }
export interface Availability {
  /** sem a capacidade da bandeja (ex.: Linux) os itens da bandeja nem aparecem */
  hidden: (id: ItemId) => boolean
  lock: (id: ItemId) => Lock | null
}

/** Disponibilidade dos itens a partir do que o host sabe fazer (`can`) e dos módulos ligados (`active`) */
export function availability(can: (cap: Capability) => boolean, active: Readonly<Record<ModuleId, boolean>>): Availability {
  return {
    hidden: (id) => (id === 'trayIcons' || id === 'tray') && !can('tray'),
    lock: (id) => {
      const def = SURFACE_ITEMS[id]
      if (def.module && !active[def.module]) return { kind: 'module', module: def.module }
      if (def.caps && !can(def.caps)) return { kind: 'cap', cap: def.caps }
      return null
    },
  }
}

/** Os itens de cada linha, na ordem. Ficha travada fica sempre em "Fora"; item escondido (sem suporte) não aparece em linha nenhuma */
export function rowItems(source: ItemsSource, avail: Availability): RowItems {
  const rows: RowItems = { notch: [], dock: [], out: [] }
  const shown = surfacesOf(source.layout)
  const seen = new Set<ItemId>()
  for (const surface of shown) {
    for (const { id, on } of itemStates(source, surface)) {
      if (avail.hidden(id)) continue
      const locked = avail.lock(id) !== null
      if (on && !locked) rows[surface].push(id)
      if (!seen.has(id)) {
        seen.add(id)
        rows.out.push(id)
      }
    }
  }
  // "Fora": só quem não está ligado em nenhuma linha que o modo mostra
  rows.out = rows.out.filter((id) => !shown.some((surface) => rows[surface].includes(id)))
  return rows
}

/** O item está ligado na tela mas a regra de não repetir o esconde ("status" já traz a bateria; a data do Só dock vai junto da hora): a ficha avisa */
export function suppressedBy(source: ItemsSource, surface: ItemSurface, id: ItemId): 'status' | 'time' | null {
  const raw = itemStates(source, surface).find((s) => s.id === id)
  if (!raw?.on) return null
  const slot = slotsFor(source, surface).find((s) => s.id === id)
  if (slot?.on) return null
  return id === 'battery' ? 'status' : id === 'date' ? 'time' : null
}

/** O item está ligado nesta superfície (valor guardado, mesmo que a regra de não repetir o esconda) */
export function isOn(source: ItemsSource, surface: ItemSurface, id: ItemId): boolean {
  return itemStates(source, surface).some((s) => s.id === id && s.on)
}

/** Liga ou desliga o item numa superfície, na chave certa. Superfície que o modo não mostra, ou onde o item não existe: devolve o mesmo objeto */
export function setItemOn(s: NotchSettings, surface: ItemSurface, id: ItemId, on: boolean): NotchSettings {
  if (!surfacesOf(s.layout).includes(surface) || !SURFACE_ITEMS[id][surface]) return s
  const source = sourceOf(s)
  if (isOn(source, surface, id) === on) return s
  const base = itemBase(source, surface, id)
  if (!base.keyed) {
    const next = setItem(source, surface, id, on)
    return next === s.surfaceItems ? s : { ...s, surfaceItems: next }
  }
  if (surface === 'dock' && id in DOCK_KEY) return { ...s, dock: { ...s.dock, [DOCK_KEY[id as keyof typeof DOCK_KEY]]: on } }
  const key = CLOSED_KEY[id]
  return key ? { ...s, closed: { ...s.closed, [key]: on } } : s
}

/** Onde um item "Fora" se liga ao clicar: a única superfície do modo ou, em "Os dois", a casa dele (o Neko e o que é do dock, embaixo; o resto, em cima) */
export function homeSurface(layout: NotchSettings['layout'], id: ItemId): ItemSurface {
  if (layout !== 'both') return layout
  return id === 'neko' || !SURFACE_ITEMS[id].notch ? 'dock' : 'notch'
}

/** Clique na ficha: na linha de uma superfície desliga ali; em "Fora" liga na casa dele */
export function toggleChip(s: NotchSettings, id: ItemId, row: Row): NotchSettings {
  return row === 'out' ? setItemOn(s, homeSurface(s.layout, id), id, true) : setItemOn(s, row, id, false)
}

/** Ordem: `id` passa a ficar antes de `before` (null = no fim) na superfície */
export function reorder(s: NotchSettings, surface: ItemSurface, id: ItemId, before: ItemId | null): NotchSettings {
  const next = moveItem(sourceOf(s), surface, id, before)
  return next === s.surfaceItems ? s : { ...s, surfaceItems: next }
}

export interface Drop {
  id: ItemId
  from: Row
  to: Row
  /** a ficha da linha de destino que passa a vir depois do item (null = no fim) */
  before: ItemId | null
}

/** Soltar a ficha: na mesma linha muda a ordem; em outra linha muda de lugar (sai da de origem); em "Fora" desliga */
export function applyDrop(s: NotchSettings, drop: Drop): NotchSettings {
  const { id, from, to, before } = drop
  if (to === 'out') return from === 'out' ? s : setItemOn(s, from, id, false)
  if (!surfacesOf(s.layout).includes(to) || !SURFACE_ITEMS[id][to]) return s
  let next = s
  if (from !== 'out' && from !== to) next = setItemOn(next, from, id, false)
  next = setItemOn(next, to, id, true)
  return reorder(next, to, id, before)
}

/** Teclado: Alt+← e Alt+→ andam uma posição na linha (delta -1 ou 1) */
export function shiftWithin(s: NotchSettings, row: ItemSurface, id: ItemId, delta: -1 | 1, items: readonly ItemId[]): NotchSettings {
  const at = items.indexOf(id)
  if (at < 0) return s
  const target = at + delta
  if (target < 0 || target >= items.length) return s
  return reorder(s, row, id, delta < 0 ? items[target] : (items[target + 1] ?? null))
}

/** Teclado: Alt+↑ e Alt+↓ levam a ficha para a linha de cima ou de baixo (no fim dela) */
export function shiftRow(s: NotchSettings, id: ItemId, from: Row, delta: -1 | 1): NotchSettings {
  const rows = rowsOfMode(s.layout)
  const to = rows[rows.indexOf(from) + delta]
  return to ? applyDrop(s, { id, from, to, before: null }) : s
}

/** As escolhas do menu da ficha */
export type Place = 'notch' | 'dock' | 'both' | 'none'
export const PLACE_LABEL: Record<Place, string> = { notch: 'Notch', dock: 'Dock', both: 'Nos dois', none: 'Nenhum' }

/** Onde o item está agora */
export function placeOf(s: NotchSettings, id: ItemId): Place {
  const source = sourceOf(s)
  const [n, d] = (['notch', 'dock'] as const).map((surface) => surfacesOf(s.layout).includes(surface) && SURFACE_ITEMS[id][surface] && isOn(source, surface, id))
  return n && d ? 'both' : n ? 'notch' : d ? 'dock' : 'none'
}

/** O que o menu oferece neste modo: só as superfícies que o modo mostra e onde o item existe; "Nos dois" só em "Os dois" */
export function placesFor(layout: NotchSettings['layout'], id: ItemId): Place[] {
  const surfaces = surfacesOf(layout).filter((surface) => SURFACE_ITEMS[id][surface])
  const places: Place[] = [...surfaces]
  if (surfaces.length === 2) places.push('both')
  return [...places, 'none']
}

/** Aplica a escolha do menu */
export function applyPlace(s: NotchSettings, id: ItemId, place: Place): NotchSettings {
  let next = s
  for (const surface of surfacesOf(s.layout)) next = setItemOn(next, surface, id, place === 'both' || place === surface)
  return next
}

/** O `data-setting` da ficha de cada item (a busca dos Ajustes rola até ela; ids antigos de `closed.*` e `dock.*` continuam valendo) */
export const ITEM_SETTING: Record<ItemId, SettingId> = {
  neko: 'closed.mascot',
  windows: 'items.windows',
  apps: 'items.apps',
  trayIcons: 'dock.tray',
  tray: 'items.trayMenu',
  time: 'closed.time',
  date: 'dock.date',
  status: 'dock.status',
  media: 'closed.media',
  usage: 'closed.usage',
  limit: 'closed.limit',
  agents: 'closed.agents',
  queue: 'closed.queue',
  fps: 'closed.fps',
  system: 'closed.system',
  battery: 'closed.battery',
  bell: 'items.bell',
  desktop: 'items.desktop',
}
