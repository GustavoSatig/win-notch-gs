// Avisos empilhados: quantos cartões estão esperando atrás do que aparece e qual é o pedido do Claude escolhido na tela.
// Funções puras (só import type e a regra de lib/surface.ts): rodam também no node --test (tools/testes/avisos-pilha.test.mjs)
import type { PermissionRequest } from './claude'
import type { LayoutMode } from './settings'
import { resolveSurface, type CardKind, type SurfaceInput } from './surface'

/** Entrada das superfícies (aceita o "Os dois": o notch dele resolve como o Modo Notch) */
export type StackInput = Omit<SurfaceInput, 'layout'> & { layout: LayoutMode }

/** Tem no máximo 2 bordas atrás do cartão (cabem na margem de 30 px do brilho) */
export const STACK_EDGES_MAX = 2

/**
 * O que apagar da entrada para o cartão que aparece hoje sair da disputa e o seguinte subir.
 * Fora da lista: painel, menus, volume, Alt+Tab e a energia do celular. Eles cobrem a tela por um momento e não são "avisos esperando"
 */
const CLEAR: Partial<Record<CardKind, Partial<SurfaceInput>>> = {
  permission: { request: 'none' },
  question: { request: 'none' },
  done: { done: 'none' },
  meeting: { meeting: false },
  reminder: { reminder: false },
  sent: { sent: false },
  focus: { focusDone: false },
  held: { held: false },
  vpnGame: { vpnGame: false },
  phoneClip: { phoneClip: false },
  screenshot: { screenshot: false },
  gameAsk: { gameAsk: false },
  phoneInbox: { phoneInbox: false },
  shortcut: { shortcutCard: false },
  scriptNotice: { scriptNotice: false },
  news: { news: false },
  battery: { battery: false },
  usage: { usage: false },
  summary: { summary: false },
  printer: { printer: false },
  screenView: { screenCard: false },
  appPeek: { appPeek: false },
}

/** Sem o que cobre a tela por um momento (painel, menus, volume, Alt+Tab, energia do celular): só sobram os avisos */
const NO_COVER: Partial<SurfaceInput> = { open: false, menu: false, appMenu: false, trayMenu: false, powerMenu: false, dockOverflow: false, keyOsd: false, altTab: false, remotePower: false }

/**
 * Os cartões que esperam a vez, do que aparece agora para o último. Repete a regra de `resolveSurface` tirando o cartão do topo até não sobrar nenhum;
 * a prioridade é a de hoje (nada muda de ordem). Os pedidos do Claude contam como um cartão só (a lista deles está em `requests`)
 */
export function pendingCards(input: StackInput): CardKind[] {
  let current: SurfaceInput = { ...input, ...NO_COVER, layout: input.layout === 'dock' ? 'dock' : 'notch' }
  const cards: CardKind[] = []
  for (let i = 0; i < 24; i += 1) {
    const card = resolveSurface(current).card
    const clear = card ? CLEAR[card] : undefined
    if (!card || !clear) break
    cards.push(card)
    current = { ...current, ...clear }
  }
  return cards
}

export interface CardStack {
  /** pedidos do Claude na fila (0 quando o cartão de cima não é um pedido) */
  asks: number
  /** posição do escolhido (0 a asks - 1) */
  index: number
  /** os avisos de outro tipo esperando atrás do cartão de cima */
  others: CardKind[]
  /** quantos cartões esperam ao todo, contando o de cima */
  total: number
  /** bordas desenhadas atrás do cartão (0 a 2) */
  edges: number
}

export const NO_STACK: CardStack = { asks: 0, index: 0, others: [], total: 0, edges: 0 }

/** Junta a lista de pendentes com os pedidos do Claude (quantos e qual está escolhido) */
export function cardStack(pending: readonly CardKind[], askCount: number, askIndex: number): CardStack {
  if (pending.length === 0) return NO_STACK
  const topAsk = pending[0] === 'permission' || pending[0] === 'question'
  const asks = topAsk ? Math.max(askCount, 1) : 0
  const others = pending.slice(1)
  const total = (topAsk ? asks : 1) + others.length
  return { asks, index: topAsk ? Math.min(Math.max(askIndex, 0), asks - 1) : 0, others, total, edges: Math.min(Math.max(total - 1, 0), STACK_EDGES_MAX) }
}

/** O contador "1 de 3" e as setas só aparecem com mais de um pedido */
export function showsCounter(stack: CardStack): boolean {
  return stack.asks > 1
}

/** O chip "+2" aparece quando sobram avisos de outro tipo */
export function showsMore(stack: CardStack): boolean {
  return stack.others.length > 0
}

/** Nome de cada aviso na dica do chip "+2" */
export const CARD_LABEL: Partial<Record<CardKind, string>> = {
  permission: 'Permissão',
  question: 'Pergunta',
  done: 'Terminou',
  meeting: 'Reunião',
  reminder: 'Lembrete', // só o rótulo: o texto do lembrete nunca vai para a dica (em chamada a tela pode estar compartilhada)
  sent: 'Fila mandada',
  focus: 'Foco',
  held: 'Avisos retidos',
  vpnGame: 'VPN no jogo',
  phoneClip: 'Texto do celular',
  screenshot: 'Print',
  gameAsk: 'Modo Jogo',
  phoneInbox: 'Do celular',
  shortcut: 'Atalho do celular',
  scriptNotice: 'Aviso de script',
  news: 'O que mudou',
  battery: 'Bateria',
  usage: 'Uso do Claude',
  summary: 'Resumo da partida',
  printer: 'Impressora',
  screenView: 'Tela vista',
  appPeek: 'Janelas do app',
}

/** "Também esperando: Reunião, Bateria" (a dica do chip) */
export function moreTitle(others: readonly CardKind[]): string {
  return 'Também esperando: ' + others.map((kind) => CARD_LABEL[kind] ?? kind).join(', ')
}

/** O pedido que a tela mostra: o escolhido (pelo id); se ele sumiu (respondido no terminal, por exemplo), o que ocupou o lugar dele na fila */
export interface AskChoice {
  id: string
  index: number
}

export function pickAsk(requests: readonly PermissionRequest[], choice: AskChoice | null): PermissionRequest | undefined {
  if (!choice) return requests[0]
  return requests.find((request) => request.id === choice.id) ?? requests[Math.min(choice.index, requests.length - 1)]
}

/**
 * A escolha que vale depois de a lista mudar: presa ao pedido que está na tela. Sem isto, a posição de um pedido já respondido faria um pedido novo
 * entrar no lugar do que está na tela. Sem escolha, ou com a fila vazia, nenhuma (volta ao mais antigo). Nada mudou: devolve a mesma
 */
export function settleChoice(requests: readonly PermissionRequest[], choice: AskChoice | null): AskChoice | null {
  const ask = choice ? pickAsk(requests, choice) : undefined
  if (!choice || !ask) return null
  const index = requests.indexOf(ask)
  return ask.id === choice.id && index === choice.index ? choice : { id: ask.id, index }
}

/** O pedido vizinho (-1 anterior, 1 seguinte), dando a volta nas pontas. Sem a posição de partida, o primeiro */
export function stepAsk(requests: readonly PermissionRequest[], currentId: string | undefined, dir: -1 | 1): PermissionRequest | undefined {
  if (requests.length === 0) return undefined
  const at = requests.findIndex((request) => request.id === currentId)
  if (at < 0) return requests[0]
  return requests[(at + dir + requests.length) % requests.length]
}
