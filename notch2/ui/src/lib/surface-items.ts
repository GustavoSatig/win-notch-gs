// O que aparece no notch e no dock em repouso, e em que ordem. Funções puras (só import type): rodam também no node --test (tools/testes/itens-superficie.test.mjs).
// Contrato e tabela de padrões: docs/planos/notch-e-dock-juntos.md §3.1 e §4.1. Espelho no host: notch2/host/settings-extra.ps1 (Get-SurfaceItemBase, Get-SurfaceItemOrder)
import type { Capability } from './capabilities'
import type { ClosedItems, DockSettings, LayoutMode, ModuleId } from './settings'

/** As duas superfícies de repouso (mesmos nomes do `surface` das mensagens ao host) */
export type ItemSurface = 'notch' | 'dock'

export const ITEM_IDS = ['neko', 'windows', 'apps', 'trayIcons', 'tray', 'time', 'date', 'status', 'media', 'usage', 'limit', 'agents', 'queue', 'fps', 'system', 'battery', 'bell', 'desktop'] as const
export type ItemId = (typeof ITEM_IDS)[number]

/** Ordem padrão de cada superfície (o que a superfície tem; o que não está aqui não existe nela) */
export const DEFAULT_ORDER: Record<ItemSurface, readonly ItemId[]> = {
  notch: ['neko', 'agents', 'fps', 'queue', 'system', 'battery', 'usage', 'limit', 'media', 'status', 'date', 'time', 'bell'],
  dock: ['neko', 'windows', 'apps', 'agents', 'fps', 'queue', 'system', 'battery', 'usage', 'limit', 'media', 'trayIcons', 'tray', 'status', 'date', 'time', 'bell', 'desktop'],
}

/** Tabela única dos itens: nome, ícone (nome do lucide), em que superfície existe e o que ele pede (capacidade do host, módulo ligado) */
export interface ItemDef {
  label: string
  /** nome do ícone do lucide-react (quem desenha mapeia; o arquivo fica sem React) */
  icon: string
  notch: boolean
  dock: boolean
  caps?: Capability
  module?: ModuleId
}

export const SURFACE_ITEMS: Record<ItemId, ItemDef> = {
  neko: { label: 'Neko', icon: 'Cat', notch: true, dock: true },
  windows: { label: 'Botão Windows', icon: 'LayoutGrid', notch: false, dock: true },
  apps: { label: 'Apps', icon: 'AppWindow', notch: false, dock: true },
  trayIcons: { label: 'Ícones da bandeja', icon: 'Layers', notch: false, dock: true, caps: 'tray' },
  tray: { label: 'Bandeja (^ e USB)', icon: 'ChevronUp', notch: false, dock: true, caps: 'tray' },
  time: { label: 'Hora', icon: 'Clock', notch: true, dock: true },
  date: { label: 'Data', icon: 'CalendarDays', notch: true, dock: true },
  status: { label: 'Rede, som, bateria e teclado', icon: 'Wifi', notch: true, dock: true },
  media: { label: 'Música', icon: 'Music', notch: true, dock: true, module: 'media' },
  usage: { label: 'Uso da IA', icon: 'Gauge', notch: true, dock: true, module: 'usage' },
  limit: { label: 'Limite do Claude', icon: 'Hourglass', notch: true, dock: true },
  agents: { label: 'Agentes', icon: 'Bot', notch: true, dock: true, module: 'agents' },
  queue: { label: 'Fila', icon: 'ListOrdered', notch: true, dock: true, module: 'queue' },
  fps: { label: 'FPS', icon: 'Gauge', notch: true, dock: true, caps: 'fps' },
  system: { label: 'CPU e RAM', icon: 'Cpu', notch: true, dock: true },
  battery: { label: 'Bateria (fora da tomada)', icon: 'Battery', notch: true, dock: true },
  bell: { label: 'Sino de avisos', icon: 'Bell', notch: true, dock: true },
  desktop: { label: 'Canto da área de trabalho', icon: 'PanelBottom', notch: false, dock: true },
}

/** Itens com chave própria em `closed` (o que o notch de hoje já guarda); o Neko do notch usa `mascot` */
const CLOSED_KEY: Partial<Record<ItemId, keyof ClosedItems>> = {
  neko: 'mascot',
  time: 'time',
  media: 'media',
  usage: 'usage',
  limit: 'limit',
  agents: 'agents',
  queue: 'queue',
  fps: 'fps',
  system: 'system',
  battery: 'battery',
}

export const isItemId = (v: unknown): v is ItemId => typeof v === 'string' && (ITEM_IDS as readonly string[]).includes(v)
const existsOn = (surface: ItemSurface, id: ItemId): boolean => (DEFAULT_ORDER[surface] as readonly ItemId[]).includes(id)

/** O que se guarda de uma superfície: só o que foge do padrão. `order` pode ser parcial (o que falta entra no lugar padrão) */
export interface ItemList {
  order: ItemId[]
  on: Partial<Record<ItemId, boolean>>
}

/** Os quatro lugares: Só notch, Só dock e, em "Os dois" (`both`), o notch e o dock */
export interface SurfaceItems {
  notch: ItemList
  dock: ItemList
  both: { notch: ItemList; dock: ItemList }
}

export const EMPTY_LIST: ItemList = { order: [], on: {} }
export const DEFAULT_SURFACE_ITEMS: SurfaceItems = { notch: EMPTY_LIST, dock: EMPTY_LIST, both: { notch: EMPTY_LIST, dock: EMPTY_LIST } }

/** Quais chaves do host dão o padrão (os itens dependem de `closed` e de `dock.tray/status/date` nos modos de hoje) */
export interface ItemsSource {
  layout: LayoutMode
  closed: ClosedItems
  dock: Pick<DockSettings, 'tray' | 'status' | 'date'>
  surfaceItems: SurfaceItems
}

type Mode = 'notch' | 'dock' | 'both'
const modeOf = (layout: LayoutMode): Mode => layout

/** A lista guardada daquele modo e superfície */
export function listOf(items: SurfaceItems, mode: Mode, surface: ItemSurface): ItemList {
  return mode === 'both' ? items.both[surface] : items[surface]
}

/** Quais superfícies aparecem em cada modo */
export const surfacesOf = (layout: LayoutMode): ItemSurface[] => (layout === 'both' ? ['notch', 'dock'] : [layout])

/** Liga/desliga de fábrica do item. `keyed`: o valor vem de uma chave própria (closed.*, dock.tray/status/date) e `on` guardado não conta (só Só notch e Só dock) */
export function itemBase(source: ItemsSource, surface: ItemSurface, id: ItemId): { keyed: boolean; on: boolean } {
  const mode = modeOf(source.layout)
  const closedKey = CLOSED_KEY[id]
  const closedOn = closedKey ? source.closed[closedKey] : false
  if (mode === 'both') {
    if (surface === 'notch') return { keyed: false, on: id === 'neko' ? false : closedKey ? closedOn : true } // notch: segue closed.* enquanto não mexerem; data, status e sino ligados; o Neko mora no dock
    return { keyed: false, on: id === 'neko' || id === 'windows' || id === 'apps' || id === 'trayIcons' || id === 'tray' } // dock: ⊞, apps, bandeja e Neko
  }
  if (surface === 'notch') return closedKey ? { keyed: true, on: closedOn } : { keyed: false, on: false } // data, status e sino: desligados, `on` guardado liga
  if (id !== 'neko' && closedKey) return { keyed: true, on: closedOn }
  if (id === 'trayIcons') return { keyed: true, on: source.dock.tray }
  if (id === 'status') return { keyed: true, on: source.dock.status }
  if (id === 'date') return { keyed: true, on: source.dock.date }
  return { keyed: false, on: id === 'neko' || id === 'apps' || id === 'tray' || id === 'bell' || id === 'desktop' } // o ⊞ fica desligado
}

/** Ordem inteira: o Neko sempre primeiro, depois a guardada (só ids da superfície, sem repetir) e, no lugar padrão relativo, os que faltam (mesma regra do `mergeOrder` da aba Controle) */
export function mergeItemOrder(surface: ItemSurface, stored: readonly ItemId[] | undefined): ItemId[] {
  const defaults = DEFAULT_ORDER[surface]
  const out: ItemId[] = ['neko']
  for (const id of stored ?? []) if (defaults.includes(id) && !out.includes(id)) out.push(id)
  defaults.forEach((id, i) => {
    if (out.includes(id)) return
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const k = out.indexOf(defaults[j])
      if (k >= 0) {
        at = k + 1
        break
      }
    }
    out.splice(at, 0, id)
  })
  return out
}

export interface ItemState {
  id: ItemId
  on: boolean
  /** o valor vem de uma chave própria: o interruptor mexe nela (closed.*, dock.*), não em `on` */
  keyed: boolean
}

/** Todos os itens da superfície, na ordem, com o estado (ligado ou não) */
export function itemStates(source: ItemsSource, surface: ItemSurface): ItemState[] {
  const list = listOf(source.surfaceItems, modeOf(source.layout), surface)
  return mergeItemOrder(surface, list.order).map((id) => {
    const base = itemBase(source, surface, id)
    const saved = list.on[id]
    return { id, keyed: base.keyed, on: !base.keyed && typeof saved === 'boolean' ? saved : base.on }
  })
}

/**
 * Os itens da superfície na ordem, já com o que o desenho precisa saber (é o que o notch e o dock percorrem). Superfície que o modo não mostra (o dock no Só notch) = vazia.
 * Duas regras de não repetir: a bateria some quando o status está no mesmo lugar (a bateria já é um dos ícones dele), e a data do Só dock só aparece junto da hora
 * (é a segunda linha dela, como sempre foi). Em "Os dois" a data aparece sozinha se for isso que ele quer
 */
export function slotsFor(source: ItemsSource, surface: ItemSurface): ItemState[] {
  if (!surfacesOf(source.layout).includes(surface)) return []
  const states = itemStates(source, surface)
  const isOn = (id: ItemId) => states.some((s) => s.id === id && s.on)
  const statusOn = isOn('status')
  const dateNeedsTime = source.layout === 'dock' && surface === 'dock' && !isOn('time')
  return states.map((s) => ((s.id === 'battery' && statusOn) || (s.id === 'date' && dateNeedsTime) ? { ...s, on: false } : s))
}

/** Os itens que aparecem em repouso na superfície, na ordem */
export function itemsFor(source: ItemsSource, surface: ItemSurface): ItemId[] {
  return slotsFor(source, surface)
    .filter((s) => s.on)
    .map((s) => s.id)
}

/** O item está ligado em alguma superfície que aparece (as leituras do host seguem isto) */
export function itemOnAnywhere(source: ItemsSource, id: ItemId): boolean {
  return surfacesOf(source.layout).some((surface) => existsOn(surface, id) && itemStates(source, surface).some((s) => s.id === id && s.on))
}

/** Os mesmos ids como `ClosedItems` (o que os chips já esperam); segundos, um campo à parte, vêm de `base` */
export function chipItems(shown: readonly ItemId[], base: ClosedItems): ClosedItems {
  const has = (id: ItemId) => shown.includes(id)
  return { mascot: has('neko'), time: has('time'), seconds: base.seconds, media: has('media'), limit: has('limit'), system: has('system'), queue: has('queue'), fps: has('fps'), usage: has('usage'), agents: has('agents'), battery: has('battery') }
}

/** Troca o item de lugar: `id` passa a ficar antes de `before` (null = no fim). O Neko não sai do começo e nada entra antes dele. Grava a ordem inteira. Mesmo lugar: devolve o mesmo objeto */
export function moveItem(source: ItemsSource, surface: ItemSurface, id: ItemId, before: ItemId | null): SurfaceItems {
  const mode = modeOf(source.layout)
  const list = listOf(source.surfaceItems, mode, surface)
  const full = mergeItemOrder(surface, list.order)
  if (id === 'neko' || !full.includes(id) || id === before) return source.surfaceItems
  const without = full.filter((x) => x !== id)
  const at = before === null ? without.length : without.indexOf(before)
  if (at < 0) return source.surfaceItems
  without.splice(Math.max(1, at), 0, id)
  if (without.every((x, i) => x === full[i])) return source.surfaceItems
  return withList(source.surfaceItems, mode, surface, { ...list, order: without })
}

/** Liga ou desliga um item "solto" (sem chave própria). Guarda só o que difere do padrão; item com chave própria devolve o mesmo objeto (quem muda é closed.* ou dock.*) */
export function setItem(source: ItemsSource, surface: ItemSurface, id: ItemId, on: boolean): SurfaceItems {
  if (!existsOn(surface, id)) return source.surfaceItems
  const base = itemBase(source, surface, id)
  if (base.keyed) return source.surfaceItems
  const mode = modeOf(source.layout)
  const list = listOf(source.surfaceItems, mode, surface)
  const next = { ...list.on }
  if (on === base.on) delete next[id]
  else next[id] = on
  return withList(source.surfaceItems, mode, surface, { ...list, on: next })
}

/** Volta ao padrão: a lista de um modo e superfície, ou tudo (sem argumentos) */
export function resetItems(items: SurfaceItems, mode?: Mode, surface?: ItemSurface): SurfaceItems {
  if (!mode) return DEFAULT_SURFACE_ITEMS
  if (surface) return withList(items, mode, surface, EMPTY_LIST)
  return mode === 'both' ? { ...items, both: { notch: EMPTY_LIST, dock: EMPTY_LIST } } : { ...items, notch: mode === 'notch' ? EMPTY_LIST : items.notch, dock: mode === 'dock' ? EMPTY_LIST : items.dock }
}

function withList(items: SurfaceItems, mode: Mode, surface: ItemSurface, list: ItemList): SurfaceItems {
  return mode === 'both' ? { ...items, both: { ...items.both, [surface]: list } } : { ...items, [surface]: list }
}

/** Tudo no padrão? */
export const isDefaultItems = (items: SurfaceItems): boolean =>
  [items.notch, items.dock, items.both.notch, items.both.dock].every((l) => l.order.length === 0 && Object.keys(l.on).length === 0)

/** O que o host mandou -> lista válida: só ids da superfície, sem repetir, `on` só com booleanos; lixo vira o padrão */
function normalizeList(raw: unknown, surface: ItemSurface): ItemList {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return EMPTY_LIST
  const r = raw as Record<string, unknown>
  const order: ItemId[] = []
  if (Array.isArray(r.order)) for (const id of r.order) if (isItemId(id) && existsOn(surface, id) && !order.includes(id)) order.push(id)
  const on: Partial<Record<ItemId, boolean>> = {}
  if (typeof r.on === 'object' && r.on !== null && !Array.isArray(r.on)) {
    for (const id of DEFAULT_ORDER[surface]) {
      const v = (r.on as Record<string, unknown>)[id]
      if (typeof v === 'boolean') on[id] = v
    }
  }
  return order.length === 0 && Object.keys(on).length === 0 ? EMPTY_LIST : { order, on }
}

export function normalizeSurfaceItems(raw: unknown): SurfaceItems {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_SURFACE_ITEMS
  const r = raw as Record<string, unknown>
  const both = typeof r.both === 'object' && r.both !== null && !Array.isArray(r.both) ? (r.both as Record<string, unknown>) : {}
  const items: SurfaceItems = {
    notch: normalizeList(r.notch, 'notch'),
    dock: normalizeList(r.dock, 'dock'),
    both: { notch: normalizeList(both.notch, 'notch'), dock: normalizeList(both.dock, 'dock') },
  }
  return isDefaultItems(items) ? DEFAULT_SURFACE_ITEMS : items
}

/** Os itens que são chips (o resto do repouso é o Neko, a hora, a data, o status, o sino e o que só o dock tem) */
export type ChipId = 'agents' | 'fps' | 'queue' | 'system' | 'battery' | 'usage' | 'limit' | 'media'
export const isChipId = (id: ItemId): id is ChipId => id === 'agents' || id === 'fps' || id === 'queue' || id === 'system' || id === 'battery' || id === 'usage' || id === 'limit' || id === 'media'

/** Nome acessível do sino de avisos, com a conta dos não vistos */
export function bellLabel(unread: number): string {
  return unread > 0 ? `Avisos do notch (${unread} ${unread === 1 ? 'novo' : 'novos'})` : 'Avisos do notch'
}
