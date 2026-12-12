// Superfície do notch: o que fica em repouso (base) e o que aparece por cima (cartão), nos dois modos.
// Funções puras (só import type): rodam também no node --test (tools/testes/surface.test.mjs)
import type { Layout, LayoutVariants } from './settings'

/** Base: Neko pendurado ou sentado | faixa (notch fechado) | dock */
export type RestKind = 'neko' | 'strip' | 'dock'
/** Cartão: aviso, menu ou painel (no Modo Notch é a própria caixa do notch; no Modo Dock fica em cima do dock) */
export type CardKind = 'permission' | 'question' | 'done' | 'meeting' | 'sent' | 'focus' | 'volume' | 'phoneClip' | 'battery' | 'usage' | 'summary' | 'printer' | 'remotePower' | 'screenView' | 'shortcut' | 'phoneInbox' | 'menu' | 'appMenu' | 'trayMenu' | 'powerMenu' | 'appPeek' | 'panel'
/** Aviso de baixa prioridade que no Modo Dock vira um trecho ao lado do Neko (o dock continua na tela) */
export type DockNoticeKind = 'done' | 'sent' | 'battery' | 'usage' | 'summary' | 'printer'

export interface SurfaceInput {
  layout: Layout
  variant: LayoutVariants
  /** ilha flutuante (arrastada para longe do topo) */
  floating: boolean
  dragging: boolean
  game: boolean
  focusRunning: boolean
  /** alguma sessão do Claude trabalhando ou esperando */
  claudeActive: boolean
  /** Dock · Neko: o mouse parou no Neko sentado (o dock aparece) */
  dockPeek: boolean
  /** app pedindo atenção (piscando) com a barra do Windows escondida no Modo Dock */
  attention: boolean
  open: boolean
  menu: boolean
  appMenu: boolean
  trayMenu: boolean
  /** menu de energia e atalhos do ⊞ do dock (botão direito) */
  powerMenu: boolean
  /** Modo Dock: mouse parado num app com janelas (prévia das janelas; o cartão de menor prioridade) */
  appPeek: boolean
  request: 'none' | 'permission' | 'question'
  /** aviso de "terminou": sem prompt na fila (plain) ou com o próximo prompt (next) */
  done: 'none' | 'plain' | 'next'
  meeting: boolean
  sent: boolean
  focusDone: boolean
  /** teclas de volume ou mudo apertadas agora (barra do notch por ~1,5 s) */
  keyOsd: boolean
  /** o celular mandou um texto e ele já está na área de transferência do PC (cartão de 3 s, sem botões) */
  phoneClip: boolean
  battery: boolean
  usage: boolean
  summary: boolean
  /** aviso da impressora 3D (aquecida e parada, impressão terminou): o de menor prioridade entre os avisos */
  printer: boolean
  /** contagem de energia pedida pelo celular (suspender, reiniciar, desligar, sair): vence tudo, até o painel e o Modo Jogo */
  remotePower: boolean
  /** o celular está vendo a tela do PC (sessão aberta): o chip "Tela vista" tem que aparecer, então o Neko sai do repouso e o dock fica à mostra */
  screenView: boolean
  /** o cartão "O celular está vendo a tela" está aberto (6 s ao começar; o chip reabre): o de menor prioridade */
  screenCard: boolean
  /** um atalho do celular começou agora (3 s): "Atalho do celular: nome". Baixa prioridade, só informa */
  shortcutCard: boolean
  /** algo que o celular mandou espera no cartão (link para abrir, arquivo que acabou de chegar): abaixo dos pedidos do Claude, acima de "terminou", nos dois modos */
  phoneInbox: boolean
}

export interface Surface {
  rest: RestKind
  card: CardKind | null
  dockNotice: DockNoticeKind | null
  /** Modo Dock com o dock na tela (no Modo Notch, sempre false) */
  dockVisible: boolean
}

/** Cartões que aparecem sozinhos (sem clique): os botões só respondem CARD_ARM_MS depois de aparecer */
export const SELF_CARDS: readonly CardKind[] = ['permission', 'question', 'done', 'meeting', 'focus', 'screenView', 'phoneInbox']

// Cartão: contagem de energia do celular (vence tudo: é o único jeito de cancelar na tela) > menus (só sem pedido do Claude) > painel (com o volume numa faixa por cima) > pergunta/permissão (fora do Modo Jogo) > teclas de volume > texto do celular copiado > o que o celular mandou (link ou arquivo) > terminou > reunião > fila mandada >
// foco acabou > prévia das janelas de um app (só no Modo Dock) > bateria, uso, resumo e impressora (no Modo Dock esses quatro viram trecho ao lado do Neko; "terminou" sem próximo também)
function resolveCard(i: SurfaceInput): CardKind | null {
  const dock = i.layout === 'dock'
  const asking = i.request !== 'none'
  if (i.remotePower) return 'remotePower'
  if (i.menu && !asking) return 'menu'
  if (i.appMenu && !asking) return 'appMenu'
  if (i.trayMenu && !asking) return 'trayMenu'
  if (i.powerMenu && !asking) return 'powerMenu'
  if (i.open) return 'panel'
  if (!i.game && asking) return i.request === 'question' ? 'question' : 'permission'
  if (i.keyOsd) return 'volume'
  if (i.phoneClip) return 'phoneClip'
  if (i.phoneInbox) return 'phoneInbox'
  if (!i.game && i.done !== 'none' && !(dock && i.done === 'plain')) return 'done'
  if (i.meeting) return 'meeting'
  if (!i.game && i.sent && !dock) return 'sent'
  if (i.focusDone) return 'focus'
  if (i.shortcutCard) return 'shortcut'
  if (dock) return i.appPeek ? 'appPeek' : i.screenCard ? 'screenView' : null
  if (i.battery) return 'battery'
  if (i.usage) return 'usage'
  if (i.summary) return 'summary'
  if (i.printer) return 'printer'
  if (i.screenCard) return 'screenView'
  return null
}

function resolveDockNotice(i: SurfaceInput): DockNoticeKind | null {
  if (i.layout !== 'dock') return null
  if (!i.game && i.done === 'plain') return 'done'
  if (!i.game && i.sent) return 'sent'
  if (i.battery) return 'battery'
  if (i.usage) return 'usage'
  if (i.summary) return 'summary'
  if (i.printer) return 'printer'
  return null
}

export function resolveSurface(i: SurfaceInput): Surface {
  const card = resolveCard(i)
  const dockNotice = resolveDockNotice(i)
  if (i.layout === 'notch') {
    const neko = i.variant.notch === 'neko' && !i.game && !i.focusRunning && !i.claudeActive && !i.floating && !i.dragging && !i.screenView
    return { rest: neko ? 'neko' : 'strip', card, dockNotice, dockVisible: false }
  }
  // Modo Dock: Claude trabalhando não mostra o dock (o humor aparece só na cor do Neko)
  const dockVisible = i.variant.dock === 'full' || card !== null || dockNotice !== null || i.game || i.focusRunning || i.dockPeek || i.attention || i.screenView
  return { rest: dockVisible ? 'dock' : 'neko', card, dockNotice, dockVisible }
}
