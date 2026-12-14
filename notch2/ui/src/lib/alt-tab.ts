// Faixa do Alt+Tab do notch: estado das mensagens `altTab` do host, janela de cartões visíveis e tamanho do cartão. Tudo puro (testes em tools/testes/alt-tab.test.mjs).
// Quem decide a janela marcada é o host (o gancho de teclado); a interface só desenha o que ele manda.
import { GLOW_MARGIN, SHOULDER } from './bounds'
import type { WindowItem } from './windows-view'

/** Quantos cartões a faixa mostra de uma vez (o host manda até 20 janelas; a faixa anda junto com a marcada) */
export const ALT_TAB_VISIBLE = 7
/** Só desenha a faixa depois disto com o Alt segurado: um Alt+Tab rápido (soltou antes) não pisca nada na tela */
export const ALT_TAB_SHOW_MS = 120
/** Seguro: se o host não mandar o fechamento, a faixa some sozinha (o host fecha em 15 s com o Alt segurado) */
export const ALT_TAB_FAILSAFE_MS = 17_000
/** Miniaturas só depois que a faixa terminou de animar (o DWM desenha por cima do WebView2) */
export const ALT_TAB_SETTLE_MS = 340

const PAD = 10 // folga da faixa em volta dos cartões
const GAP = 6 // entre cartões
const CARD_PAD = 4 // dentro do cartão
const LABEL_H = 18 // linha do ícone e do título embaixo da miniatura
const NAME_H = 20 // linha com o título inteiro da janela marcada
export const ALT_TAB_CARD_MAX_W = 120
export const ALT_TAB_CARD_MIN_W = 72
const MIN_W = 240 // com poucas janelas a faixa não fica menor que isto (cabe o título e o contador)
const EDGE = 2 * (SHOULDER + GLOW_MARGIN) // o notch não pode passar da janela menos a curva e o brilho de cada lado

export interface AltTabState {
  open: boolean
  items: WindowItem[]
  /** janela marcada (índice na lista inteira) */
  index: number
  /** primeiro cartão da faixa (índice na lista inteira) */
  start: number
}

export const ALT_TAB_CLOSED: AltTabState = { open: false, items: [], index: 0, start: 0 }

/** Mensagem `altTab` do host (formato em contracts/messages.ts) */
export interface AltTabMessage {
  open?: boolean
  items?: unknown
  index?: unknown
}

/** Índice dentro da lista (0 se vazia; lixo vira 0) */
export function clampIndex(index: unknown, total: number): number {
  if (total <= 0 || typeof index !== 'number' || !Number.isFinite(index)) return 0
  return Math.min(Math.max(0, Math.trunc(index)), total - 1)
}

/** Primeiro cartão da faixa: fica onde estava e só anda o mínimo para a janela marcada aparecer (sem pular a cada passo) */
export function rangeStart(total: number, index: number, prevStart: number, visible = ALT_TAB_VISIBLE): number {
  const maxStart = Math.max(0, total - visible)
  let start = prevStart
  if (index < start) start = index
  else if (index >= start + visible) start = index - visible + 1
  return Math.min(Math.max(0, start), maxStart)
}

/** Só entra o que parece uma janela do host (id e título texto); o resto é ignorado em vez de quebrar a faixa */
function cleanItems(items: unknown): WindowItem[] {
  if (!Array.isArray(items)) return []
  const out: WindowItem[] = []
  for (const raw of items as unknown[]) {
    if (!raw || typeof raw !== 'object') continue
    const item = raw as Partial<WindowItem>
    if (typeof item.id !== 'string' || !item.id) continue
    out.push({
      id: item.id,
      title: typeof item.title === 'string' ? item.title : '',
      app: typeof item.app === 'string' ? item.app : '',
      icon: typeof item.icon === 'string' ? item.icon : null,
      minimized: item.minimized === true,
      screen: typeof item.screen === 'string' ? item.screen : null,
    })
  }
  return out
}

/** Novo estado depois de uma mensagem altTab: open true abre (lista e marcada), open false fecha, só index move a marcada */
export function reduceAltTab(state: AltTabState, message: AltTabMessage): AltTabState {
  if (message.open === false) return ALT_TAB_CLOSED
  if (message.open === true) {
    const items = cleanItems(message.items)
    if (!items.length) return ALT_TAB_CLOSED
    const index = clampIndex(message.index, items.length)
    return { open: true, items, index, start: rangeStart(items.length, index, 0) }
  }
  if (!state.open || message.index === undefined) return state
  const index = clampIndex(message.index, state.items.length)
  return { ...state, index, start: rangeStart(state.items.length, index, state.start) }
}

/** Os cartões que aparecem agora (a fatia da lista), com o índice de cada um na lista inteira */
export function visibleCards(state: AltTabState): { item: WindowItem; index: number }[] {
  return state.items.slice(state.start, state.start + ALT_TAB_VISIBLE).map((item, i) => ({ item, index: state.start + i }))
}

export interface AltTabLayout {
  w: number
  h: number
  cardW: number
  cardH: number
  thumbW: number
  thumbH: number
  /** quantos cartões cabem agora */
  count: number
}

/** Tamanho da faixa em px de CSS: cada cartão tem até 120 de largura e encolhe até 72 para caber na janela de agora (tamanhos P, M e G) */
export function altTabLayout(total: number, view: { w: number }): AltTabLayout {
  const count = Math.max(1, Math.min(total, ALT_TAB_VISIBLE))
  const inner = Math.max(MIN_W - 2 * PAD, view.w - EDGE - 2 * PAD)
  const cardW = Math.min(ALT_TAB_CARD_MAX_W, Math.max(ALT_TAB_CARD_MIN_W, Math.floor((inner - (count - 1) * GAP) / count)))
  const thumbW = cardW - 2 * CARD_PAD
  const thumbH = Math.round(thumbW * 0.6)
  const cardH = CARD_PAD + thumbH + 3 + LABEL_H + CARD_PAD
  const w = Math.max(MIN_W, count * cardW + (count - 1) * GAP + 2 * PAD)
  return { w: Math.round(w), h: PAD + cardH + 6 + NAME_H + PAD, cardW, cardH, thumbW, thumbH, count }
}

/** Texto do cartão e da linha de baixo: o título da janela ou, sem título, o nome do app */
export function altTabLabel(item: WindowItem): string {
  return item.title || item.app || 'Janela'
}

/** "3/12" quando a lista é maior que a faixa; vazio quando todas cabem */
export function altTabCounter(state: AltTabState): string {
  return state.items.length > ALT_TAB_VISIBLE ? `${state.index + 1}/${state.items.length}` : ''
}
