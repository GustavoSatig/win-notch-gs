import type { CSSProperties } from 'react'
import { reorderPinned } from './dock'

// Aba Controle editável: quais itens aparecem, em que ordem dentro de cada grupo e (Blocos e Conexões) quais ficam largos. Regras puras, sem React.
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

/** Itens largos (2 colunas). 1 = normal e não se grava */
export type ControlSizes = Partial<Record<ControlItemId, 2>>

export interface ControlLayout {
  /** ordem dos itens por grupo (só grupos que mudaram); id que falta entra na posição padrão */
  order: Partial<Record<ControlGroupId, ControlItemId[]>>
  /** itens escondidos */
  hidden: ControlItemId[]
  /** itens largos (só Blocos e Conexões); o que não cabe volta a normal na tela (`fitSizes`) */
  sizes: ControlSizes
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
export const DEFAULT_CONTROL_LAYOUT: ControlLayout = { order: {}, hidden: [], sizes: {} }

/** Grupos em que o item pode ficar largo: colunas, fileiras (nunca passa disso: é a altura de hoje), como a fileira incompleta se comporta
 *  (`stretch` = estica até o fim, como os blocos; `align` = mantém as colunas alinhadas com a fileira de cima, como as pílulas), vão entre itens e o lado do quadradinho do escondido (px) */
export interface SizeGroup {
  cols: number
  rows: number
  fill: 'stretch' | 'align'
  gap: number
  square: number
}

export const SIZE_GROUPS: Partial<Record<ControlGroupId, SizeGroup>> = {
  tiles: { cols: 3, rows: 1, fill: 'stretch', gap: 8, square: 44 },
  connections: { cols: 3, rows: 2, fill: 'align', gap: 8, square: 30 },
}

/** O grupo aceita itens largos? */
export const isSizeGroup = (group: ControlGroupId): boolean => SIZE_GROUPS[group] !== undefined

const isGroup = (v: string): v is ControlGroupId => Object.prototype.hasOwnProperty.call(CONTROL_GROUPS, v)
const isItem = (v: unknown): v is ControlItemId => typeof v === 'string' && GROUP_OF.has(v as ControlItemId)

/** O que veio do host (ou do arquivo) -> desenho válido: só grupos e itens conhecidos, sem repetição; lixo vira o padrão */
export function normalizeControlLayout(raw: unknown): ControlLayout {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_CONTROL_LAYOUT
  const r = raw as { order?: unknown; hidden?: unknown; sizes?: unknown }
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
  // só Blocos e Conexões ficam largos, e só com o valor 2
  const sizes: ControlSizes = {}
  if (typeof r.sizes === 'object' && r.sizes !== null && !Array.isArray(r.sizes)) {
    for (const [id, value] of Object.entries(r.sizes)) if (isItem(id) && value === 2 && isSizeGroup(groupOf(id))) sizes[id] = 2
  }
  return Object.keys(order).length || hidden.length || Object.keys(sizes).length ? { order, hidden, sizes } : DEFAULT_CONTROL_LAYOUT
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
  return Object.keys(order).length || clean.hidden.length || Object.keys(clean.sizes).length ? { order, hidden: clean.hidden, sizes: clean.sizes } : DEFAULT_CONTROL_LAYOUT
}

// ---------- Tamanho dos itens (Blocos e Conexões) ----------

const sizesOf = (layout: ControlLayout): ControlSizes => layout.sizes ?? {}

/** Os itens do grupo que ocupam coluna agora (disponíveis e não escondidos), na ordem */
const visibleIds = (group: ControlGroupId, available: readonly ControlItemId[], layout: ControlLayout): ControlItemId[] =>
  arrangeGroup(group, available, layout, false).map((a) => a.id)

/**
 * Arruma os itens em fileiras de `cols` colunas, em ordem e sem reordenar: o item que não cabe na fileira vai para a próxima.
 * `spans` = colunas de cada item (1 ou 2); devolve, por fileira, os índices de `spans`
 */
export function packRows(spans: readonly number[], cols: number): number[][] {
  const rows: number[][] = []
  let used = 0
  spans.forEach((span, i) => {
    const width = Math.min(Math.max(1, span), cols)
    if (!rows.length || used + width > cols) {
      rows.push([])
      used = 0
    }
    rows[rows.length - 1].push(i)
    used += width
  })
  return rows
}

/**
 * Tamanho de cada item à mostra (`visible`, na ordem) como vai para a tela: os largos do desenho, mas se passar das fileiras do grupo
 * o ÚLTIMO largo volta a normal, um a um, até caber. Vale sempre na tela (também no celular e com item que apareceu depois)
 */
export function fitSizes(group: ControlGroupId, visible: readonly ControlItemId[], layout: ControlLayout): Map<ControlItemId, 1 | 2> {
  const spec = SIZE_GROUPS[group]
  const spans = visible.map((id) => (spec && sizesOf(layout)[id] === 2 ? 2 : 1))
  if (spec) {
    while (packRows(spans, spec.cols).length > spec.rows) {
      const last = spans.lastIndexOf(2)
      if (last < 0) break
      spans[last] = 1
    }
  }
  return new Map(visible.map((id, i) => [id, spans[i] as 1 | 2]))
}

/** O item (à mostra, normal) pode ficar largo sem passar das fileiras do grupo? */
export function canWiden(group: ControlGroupId, visible: readonly ControlItemId[], layout: ControlLayout, id: ControlItemId): boolean {
  const spec = SIZE_GROUPS[group]
  const at = visible.indexOf(id)
  if (!spec || at < 0) return false
  const fitted = fitSizes(group, visible, layout)
  if (fitted.get(id) === 2) return false
  const spans = visible.map((v) => fitted.get(v) ?? 1)
  spans[at] = 2
  return packRows(spans, spec.cols).length <= spec.rows
}

/** O item está largo agora na tela? (já com o encaixe) */
export function isWide(group: ControlGroupId, available: readonly ControlItemId[], layout: ControlLayout, id: ControlItemId): boolean {
  return fitSizes(group, visibleIds(group, available, layout), layout).get(id) === 2
}

/**
 * Liga (`wide`) ou desliga o tamanho largo de um item. Grava junto os tamanhos como estão na tela (o que não coube já voltou a normal).
 * Sem espaço, item escondido ou grupo sem tamanho: devolve o mesmo objeto
 */
export function setSize(layout: ControlLayout, group: ControlGroupId, available: readonly ControlItemId[], id: ControlItemId, wide: boolean): ControlLayout {
  if (!isSizeGroup(group) || !GROUP_OF.has(id) || groupOf(id) !== group) return layout
  const visible = visibleIds(group, available, layout)
  const fitted = fitSizes(group, visible, layout)
  if (wide === (fitted.get(id) === 2)) return layout
  if (wide && !canWiden(group, visible, layout, id)) return layout
  const sizes: ControlSizes = { ...sizesOf(layout) }
  for (const v of visible) {
    if (fitted.get(v) === 2) sizes[v] = 2
    else delete sizes[v]
  }
  if (wide) sizes[id] = 2
  else delete sizes[id]
  return { ...layout, sizes }
}

/** Alterna normal <-> largo (a alça "↔") */
export function toggleSize(layout: ControlLayout, group: ControlGroupId, available: readonly ControlItemId[], id: ControlItemId): ControlLayout {
  return setSize(layout, group, available, id, !isWide(group, available, layout, id))
}

/**
 * Depois de uma ação da edição (mostrar um item, mudar de lugar): se o que vai para a tela não cabe, grava já os tamanhos encaixados,
 * para o que está salvo ser igual ao que se vê. Nada a mudar: devolve o mesmo objeto
 */
export function fitLayout(layout: ControlLayout, group: ControlGroupId, available: readonly ControlItemId[]): ControlLayout {
  if (!isSizeGroup(group)) return layout
  const visible = visibleIds(group, available, layout)
  const fitted = fitSizes(group, visible, layout)
  const sizes: ControlSizes = { ...sizesOf(layout) }
  let changed = false
  for (const v of visible) {
    if (sizes[v] === 2 && fitted.get(v) !== 2) {
      delete sizes[v]
      changed = true
    }
  }
  return changed ? { ...layout, sizes } : layout
}

/** Uma vaga de uma fileira: o item, se está escondido (vira quadradinho, 0 colunas) e quantas colunas ocupa */
export interface RowCell {
  id: ControlItemId
  hidden: boolean
  span: 1 | 2
}

/**
 * As fileiras de um grupo para desenhar. Sem `SIZE_GROUPS` (ou sem nada largo) é a fileira de sempre. Os escondidos (só na edição) entram como quadradinho sem
 * coluna, na fileira do item à mostra que vem antes (ou na primeira com espaço depois dela; se nenhuma tem e o grupo ainda tem fileira sobrando, numa nova)
 */
export function layoutRows(group: ControlGroupId, items: readonly ArrangedItem[], layout: ControlLayout): RowCell[][] {
  const spec = SIZE_GROUPS[group]
  if (!spec) return items.length ? [items.map(({ id, hidden }) => ({ id, hidden, span: 1 as const }))] : []
  const visible = items.filter((i) => !i.hidden)
  const fitted = fitSizes(group, visible.map((i) => i.id), layout)
  const spans = visible.map((i) => fitted.get(i.id) ?? 1)
  const packed = packRows(spans, spec.cols)
  const used = packed.map((row) => row.reduce((n, i) => n + spans[i], 0))
  const rowOf = new Map<ControlItemId, number>()
  packed.forEach((row, r) => row.forEach((i) => rowOf.set(visible[i].id, r)))
  const rows: { index: number; cell: RowCell }[][] = packed.map(() => [])
  let anchor = 0
  items.forEach((item, index) => {
    if (!item.hidden) {
      anchor = rowOf.get(item.id) ?? 0
      rows[anchor].push({ index, cell: { id: item.id, hidden: false, span: fitted.get(item.id) ?? 1 } })
      return
    }
    if (!rows.length) {
      rows.push([])
      used.push(0)
    }
    let row = anchor
    while (row < rows.length && used[row] >= spec.cols) row++
    if (row >= rows.length) {
      if (rows.length < spec.rows) {
        rows.push([])
        used.push(0)
        row = rows.length - 1
      } else row = anchor
    }
    rows[row].push({ index, cell: { id: item.id, hidden: true, span: 1 } })
  })
  return rows.map((r) => r.sort((a, b) => a.index - b.index).map((x) => x.cell))
}

/** Estilo da vaga dentro da fileira (flex): largura pela quantidade de colunas; o escondido é um quadrado fixo. Grupo sem tamanho: nenhum */
export function cellStyle(group: ControlGroupId, cell: RowCell): CSSProperties | undefined {
  const spec = SIZE_GROUPS[group]
  if (!spec) return undefined
  if (cell.hidden) return { flex: 'none', width: spec.square, height: spec.square }
  if (spec.fill === 'stretch') {
    // o bloco normal nunca fica menor que uma coluna: com um quadradinho na fileira (edição), quem cede espaço é o largo
    return cell.span === 1 ? { flex: '1 1 0%', minWidth: `calc((100% - ${(spec.cols - 1) * spec.gap}px) / ${spec.cols})` } : { flex: `${cell.span} 1 0%` }
  }
  // 'align': a largura de `span` colunas da grade inteira; fileira incompleta deixa o resto vazio e as colunas continuam alinhadas com a de cima
  return { flex: `0 1 calc((100% - ${(spec.cols - 1) * spec.gap}px) / ${spec.cols} * ${cell.span} + ${(cell.span - 1) * spec.gap}px)` }
}

/** Qual controle de energia mostrar: o Modo Avell, o modo do Windows ou nenhum. Sem a 1ª leitura (`controls` nulo) decide pela capacidade, nunca mostra "Modo Avell" num note sem a Avell */
export function powerKind(controls: { avell: unknown; powerMode: unknown } | null, canAvell: boolean, platform: string): 'avell' | 'windows' | null {
  if (!controls) return canAvell ? 'avell' : platform === 'windows' ? 'windows' : null
  if (Boolean(controls.avell) && canAvell) return 'avell'
  if (platform !== 'windows' && controls.powerMode === null) return null
  return 'windows'
}
