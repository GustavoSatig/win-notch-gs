import { reorderPinned } from './dock'

// Aba Controle editável: quais itens aparecem e em que ordem dentro de cada grupo. Regras puras, sem React.
// O desenho salvo (seção `notch`, chave `controle`) só guarda o que foge do padrão; a disponibilidade (o que a máquina tem) continua vindo das regras de sempre

export type ControlGroupId = 'sliders' | 'tiles' | 'connections' | 'power' | 'stats' | 'screens' | 'windows'

export type ControlItemId =
  | 'brightness' | 'volume'
  | 'wifi' | 'bluetooth' | 'gameMode'
  | 'airplane' | 'hotspot' | 'display' | 'tailscale' | 'vpn'
  | 'power'
  | 'cpu' | 'ram' | 'gpu' | 'battery'
  | 'background' | 'docker' | 'printer' | 'phone' | 'keyboard'
  | 'settings' | 'taskmgr' | 'snip' | 'lock' | 'avell'

export interface ControlLayout {
  /** ordem dos itens por grupo (só grupos que mudaram); id que falta entra na posição padrão */
  order: Partial<Record<ControlGroupId, ControlItemId[]>>
  /** itens escondidos */
  hidden: ControlItemId[]
}

export interface ControlGroup {
  /** itens do grupo, na ordem padrão */
  items: readonly ControlItemId[]
  /** a ordem muda (arrastar); falso = só esconder */
  reorder: boolean
  label: string
}

export const CONTROL_GROUPS: Record<ControlGroupId, ControlGroup> = {
  sliders: { items: ['brightness', 'volume'], reorder: true, label: 'Brilho e volume' },
  tiles: { items: ['wifi', 'bluetooth', 'gameMode'], reorder: true, label: 'Blocos' },
  connections: { items: ['airplane', 'hotspot', 'display', 'tailscale', 'vpn'], reorder: true, label: 'Conexões' },
  power: { items: ['power'], reorder: false, label: 'Energia' },
  stats: { items: ['cpu', 'ram', 'gpu', 'battery'], reorder: false, label: 'Números' },
  screens: { items: ['background', 'docker', 'printer', 'phone', 'keyboard'], reorder: true, label: 'Telas' },
  windows: { items: ['settings', 'taskmgr', 'snip', 'lock', 'avell'], reorder: true, label: 'Windows' },
}

export const CONTROL_GROUP_IDS = Object.keys(CONTROL_GROUPS) as ControlGroupId[]

const GROUP_OF = new Map<ControlItemId, ControlGroupId>()
for (const g of CONTROL_GROUP_IDS) for (const id of CONTROL_GROUPS[g].items) GROUP_OF.set(id, g)

/** Grupo de um item */
export const groupOf = (id: ControlItemId): ControlGroupId => GROUP_OF.get(id)!

/** Padrão: tudo à mostra, na ordem de sempre */
export const DEFAULT_CONTROL_LAYOUT: ControlLayout = { order: {}, hidden: [] }

const isGroup = (v: string): v is ControlGroupId => Object.prototype.hasOwnProperty.call(CONTROL_GROUPS, v)
const isItem = (v: unknown): v is ControlItemId => typeof v === 'string' && GROUP_OF.has(v as ControlItemId)

/** O que veio do host (ou do arquivo) -> desenho válido: só grupos e itens conhecidos, sem repetição; lixo vira o padrão */
export function normalizeControlLayout(raw: unknown): ControlLayout {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_CONTROL_LAYOUT
  const r = raw as { order?: unknown; hidden?: unknown }
  const order: ControlLayout['order'] = {}
  if (typeof r.order === 'object' && r.order !== null && !Array.isArray(r.order)) {
    for (const [group, ids] of Object.entries(r.order)) {
      if (!isGroup(group) || !CONTROL_GROUPS[group].reorder || !Array.isArray(ids)) continue
      const list: ControlItemId[] = []
      for (const id of ids) if (isItem(id) && groupOf(id) === group && !list.includes(id)) list.push(id)
      if (list.length) order[group] = list
    }
  }
  const hidden: ControlItemId[] = []
  if (Array.isArray(r.hidden)) for (const id of r.hidden) if (isItem(id) && !hidden.includes(id)) hidden.push(id)
  return Object.keys(order).length || hidden.length ? { order, hidden } : DEFAULT_CONTROL_LAYOUT
}

/** Ordem inteira de um grupo: a salva (só ids do grupo) e, no lugar padrão relativo, os ids que faltam (item novo de versão futura) */
export function mergeOrder(group: ControlGroupId, stored: readonly ControlItemId[] | undefined): ControlItemId[] {
  const defaults = CONTROL_GROUPS[group].items
  const out: ControlItemId[] = []
  for (const id of stored ?? []) if (defaults.includes(id) && !out.includes(id)) out.push(id)
  defaults.forEach((id, i) => {
    if (out.includes(id)) return
    // entra logo depois do vizinho de antes (o mais próximo que já está na lista); sem vizinho, no começo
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

export interface ArrangedItem {
  id: ControlItemId
  hidden: boolean
}

/**
 * Os itens do grupo na ordem a mostrar. `available` = o que a máquina tem agora (as regras de sempre); item indisponível nunca entra.
 * Fora da edição o escondido sai; na edição ele entra com `hidden: true`. Grupo sem `reorder` segue a ordem padrão
 */
export function arrangeGroup(group: ControlGroupId, available: readonly ControlItemId[], layout: ControlLayout, editing: boolean): ArrangedItem[] {
  const spec = CONTROL_GROUPS[group]
  const order = spec.reorder ? mergeOrder(group, layout.order[group]) : [...spec.items]
  const out: ArrangedItem[] = []
  for (const id of order) {
    if (!available.includes(id)) continue
    const hidden = layout.hidden.includes(id)
    if (hidden && !editing) continue
    out.push({ id, hidden })
  }
  return out
}

/** Esconde ou mostra um item */
export function toggleHidden(layout: ControlLayout, id: ControlItemId): ControlLayout {
  if (!GROUP_OF.has(id)) return layout
  const hidden = layout.hidden.includes(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id]
  return { ...layout, hidden }
}

/** Move `id` para antes de `before` (null = fim) dentro do grupo. Grava a ordem inteira do grupo (inclusive o que a máquina não tem). Mesmo lugar: devolve o mesmo objeto */
export function moveItem(layout: ControlLayout, group: ControlGroupId, id: ControlItemId, before: ControlItemId | null): ControlLayout {
  if (!CONTROL_GROUPS[group].reorder) return layout
  const full = mergeOrder(group, layout.order[group])
  const next = reorderPinned(full, id, before) as ControlItemId[]
  if (next === full) return layout
  return { ...layout, order: { ...layout.order, [group]: next } }
}

/** Move `id` uma casa para a esquerda (-1) ou a direita (+1) entre os itens que a máquina tem; na borda devolve o mesmo objeto */
export function moveByStep(layout: ControlLayout, group: ControlGroupId, id: ControlItemId, step: -1 | 1, available: readonly ControlItemId[]): ControlLayout {
  const visible = arrangeGroup(group, available, layout, true).map((a) => a.id)
  const at = visible.indexOf(id)
  const to = at + step
  if (at < 0 || to < 0 || to >= visible.length) return layout
  return moveItem(layout, group, id, step < 0 ? visible[to] : (visible[to + 1] ?? null))
}

export interface SlotRect {
  left: number
  top: number
  width: number
  height: number
}

/** Folga (px) em volta das vagas em que ainda vale soltar */
export const DROP_MARGIN = 14

/** Vaga de destino para o ponteiro em (x, y): a de centro mais perto (vale para grade de 2 dimensões). -1 = fora do grupo (soltar cancela) */
export function dropSlot(rects: readonly SlotRect[], x: number, y: number): number {
  if (!rects.length) return -1
  const left = Math.min(...rects.map((r) => r.left)) - DROP_MARGIN
  const right = Math.max(...rects.map((r) => r.left + r.width)) + DROP_MARGIN
  const top = Math.min(...rects.map((r) => r.top)) - DROP_MARGIN
  const bottom = Math.max(...rects.map((r) => r.top + r.height)) + DROP_MARGIN
  if (x < left || x > right || y < top || y > bottom) return -1
  let best = -1
  let bestDistance = Infinity
  rects.forEach((r, i) => {
    const d = (x - (r.left + r.width / 2)) ** 2 + (y - (r.top + r.height / 2)) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = i
    }
  })
  return best
}

/** É o desenho padrão (nada escondido, nenhuma ordem fora do padrão)? */
export function isDefaultLayout(layout: ControlLayout): boolean {
  return compactLayout(layout) === DEFAULT_CONTROL_LAYOUT
}

/** O desenho sem o que não muda nada (ordem igual à padrão, repetidos); no padrão devolve DEFAULT_CONTROL_LAYOUT. É o que se salva */
export function compactLayout(layout: ControlLayout): ControlLayout {
  const clean = normalizeControlLayout(layout)
  const order: ControlLayout['order'] = {}
  for (const group of CONTROL_GROUP_IDS) {
    const stored = clean.order[group]
    if (!stored) continue
    const full = mergeOrder(group, stored)
    if (full.some((id, i) => id !== CONTROL_GROUPS[group].items[i])) order[group] = full
  }
  return Object.keys(order).length || clean.hidden.length ? { order, hidden: clean.hidden } : DEFAULT_CONTROL_LAYOUT
}

/** Qual controle de energia mostrar: o Modo Avell, o modo do Windows ou nenhum. Sem a 1ª leitura (`controls` nulo) decide pela capacidade, nunca mostra "Modo Avell" num note sem a Avell */
export function powerKind(controls: { avell: unknown; powerMode: unknown } | null, canAvell: boolean, platform: string): 'avell' | 'windows' | null {
  if (!controls) return canAvell ? 'avell' : platform === 'windows' ? 'windows' : null
  if (Boolean(controls.avell) && canAvell) return 'avell'
  if (platform !== 'windows' && controls.powerMode === null) return null
  return 'windows'
}
