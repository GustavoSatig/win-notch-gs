// Superfície do notch: o que fica em repouso (base) e o que aparece por cima (cartão), nos dois modos.
// Funções puras (só import type): rodam também no node --test (tools/testes/surface.test.mjs)
import type { Layout, LayoutVariants } from './settings'

/** Base: Neko pendurado ou sentado | faixa (notch fechado) | dock | linha fina (Modo fino, só no Modo Notch) */
export type RestKind = 'neko' | 'strip' | 'dock' | 'thin'
/** Cartão: aviso, menu ou painel (no Modo Notch é a própria caixa do notch; no Modo Dock fica em cima do dock) */
export type CardKind = 'permission' | 'question' | 'done' | 'meeting' | 'reminder' | 'sent' | 'focus' | 'held' | 'vpnGame' | 'volume' | 'phoneClip' | 'screenshot' | 'gameAsk' | 'battery' | 'usage' | 'summary' | 'printer' | 'remotePower' | 'altTab' | 'screenView' | 'shortcut' | 'scriptNotice' | 'news' | 'phoneInbox' | 'menu' | 'appMenu' | 'trayMenu' | 'powerMenu' | 'dockOverflow' | 'appPeek' | 'panel'
/** Aviso de baixa prioridade que no Modo Dock vira um trecho ao lado do Neko (o dock continua na tela) */
export type DockNoticeKind = 'vpnGame' | 'done' | 'sent' | 'battery' | 'usage' | 'summary' | 'printer'

export interface SurfaceInput {
  layout: Layout
  variant: LayoutVariants
  /** Modo fino: repouso só com a linha (Modo Notch) ou o Neko sentado (Modo Dock); os avisos de baixa prioridade (THIN_QUIET) não aparecem */
  thin: boolean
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
  /** "…" do dock: o cartão com os apps que não couberam na barra */
  dockOverflow: boolean
  /** Modo Dock: mouse parado num app com janelas (prévia das janelas; o cartão de menor prioridade) */
  appPeek: boolean
  request: 'none' | 'permission' | 'question'
  /** aviso de "terminou": sem prompt na fila (plain) ou com o próximo prompt (next) */
  done: 'none' | 'plain' | 'next'
  meeting: boolean
  /** um lembrete venceu e o cartão com a soneca está na vez (60 s). Não aparece no Modo Jogo; em chamada o cartão não mostra o texto */
  reminder: boolean
  sent: boolean
  focusDone: boolean
  /** o Modo Jogo acabou de ligar com VPN ligada (6 s): o ping pode subir. Raro e acionável: não some no Modo fino nem em chamada (o texto só leva rótulos de cliente) */
  vpnGame: boolean
  /** teclas de volume ou mudo apertadas agora (barra do notch por ~1,5 s) */
  keyOsd: boolean
  /** o celular mandou um texto e ele já está na área de transferência do PC (cartão de 3 s, sem botões) */
  phoneClip: boolean
  /** um print novo virou cartão (8 s): responde a um gesto da pessoa, então aparece também no Modo fino, em chamada (sem miniatura) e em silêncio. Não aparece no Modo Jogo */
  screenshot: boolean
  /** a janela da FACEIT veio para a frente com o Modo Jogo desligado: o cartão "Vai jogar?" (12 s, [Ligar Modo Jogo] e ×). Responde a um gesto da pessoa (abrir a FACEIT), então aparece também no Modo fino, em chamada (sem nada além da contagem de apps) e em silêncio. Não aparece no Modo Jogo. Fica logo abaixo do print na prioridade */
  gameAsk: boolean
  battery: boolean
  usage: boolean
  summary: boolean
  /** aviso da impressora 3D (aquecida e parada, impressão terminou): o de menor prioridade entre os avisos */
  printer: boolean
  /** contagem de energia pedida pelo celular (suspender, reiniciar, desligar, sair): vence tudo, até o painel e o Modo Jogo */
  remotePower: boolean
  /** faixa do Alt+Tab do notch aberta (Alt segurado, depois de 120 ms): vence o painel e os menus, só perde para a energia do celular */
  altTab: boolean
  /** o celular está vendo a tela do PC (sessão aberta): o chip "Tela vista" tem que aparecer, então o Neko sai do repouso e o dock fica à mostra */
  screenView: boolean
  /** o cartão "O celular está vendo a tela" está aberto (6 s ao começar; o chip reabre): o de menor prioridade */
  screenCard: boolean
  /** um atalho do celular começou agora (3 s): "Atalho do celular: nome". Baixa prioridade, só informa */
  shortcutCard: boolean
  /** aviso vindo de script (6 s): só informa. Some no Modo fino, em silêncio e no Modo Jogo (fica no sino) */
  scriptNotice: boolean
  /** o notch foi atualizado (30 s, uma vez por versão): o de menor prioridade de todos. Some no Modo fino, em silêncio e no Modo Jogo (fica no sino) */
  news: boolean
  /** algo que o celular mandou espera no cartão (link para abrir, arquivo que acabou de chegar): abaixo dos pedidos do Claude, acima de "terminou", nos dois modos */
  phoneInbox: boolean
  /** o cartão ao sair do silêncio ("4 avisos no silêncio"): 20 s, abaixo do fim do foco. Não aparece no Modo fino (os avisos ficam no sino) */
  held: boolean
  /** silêncio de qualquer motivo que esconde os avisos de baixa prioridade (lib/quiet.ts › hush: chamada, silêncio manual, foco). Somem como no Modo fino */
  quiet: boolean
}

export interface Surface {
  rest: RestKind
  card: CardKind | null
  dockNotice: DockNoticeKind | null
  /** Modo Dock com o dock na tela (no Modo Notch, sempre false) */
  dockVisible: boolean
}

/**
 * Modo fino e silêncio (`quiet`: chamada, silêncio manual, foco): os avisos de baixa prioridade (terminou, fila mandada, bateria, uso da IA, resumo da partida, impressora, aviso de script e novidades) nem entram na disputa por
 * cartão e pelo trecho ao lado do Neko no Modo Dock. Bateria, uso e impressora já ficam no sino; com o celular, "terminou" vira push (ponte, só com o fino ligado).
 * Em silêncio só esses avisos somem: o pedido e a pergunta do Claude continuam (em chamada, só com a ferramenta e o projeto, porque a tela pode estar compartilhada; isso é do `discreet`, não daqui).
 * Continuam: pedido e pergunta do Claude, reunião, lembrete, foco, volume, menus, painel, energia pedida pelo celular, tela vista, texto e arquivo do celular, print, "Vai jogar?" da FACEIT, atalho do celular e a prévia do dock.
 * O cartão `held` também sai da disputa nos dois casos: no Modo fino porque os avisos ficam no sino, em silêncio porque ainda não acabou.
 */
function hushed(i: SurfaceInput): SurfaceInput {
  return i.thin || i.quiet ? { ...i, done: 'none', sent: false, battery: false, usage: false, summary: false, printer: false, held: false, scriptNotice: false, news: false } : i
}

/** Cartões que aparecem sozinhos (sem clique): os botões só respondem CARD_ARM_MS depois de aparecer */
export const SELF_CARDS: readonly CardKind[] = ['permission', 'question', 'done', 'meeting', 'reminder', 'focus', 'held', 'screenView', 'phoneInbox', 'screenshot', 'gameAsk', 'news']

// Cartão: contagem de energia do celular (vence tudo: é o único jeito de cancelar na tela) > faixa do Alt+Tab (o Alt está segurado agora) > menus (só sem pedido do Claude) > painel (com o volume numa faixa por cima) > pergunta/permissão (fora do Modo Jogo) > teclas de volume > texto do celular copiado > print (fora do Modo Jogo) > "Vai jogar?" da FACEIT (fora do Modo Jogo) > o que o celular mandou (link ou arquivo) > terminou > reunião > lembrete (fora do Modo Jogo) > fila mandada >
// foco acabou > avisos retidos no silêncio > VPN ligada no Modo Jogo (só no Modo Notch) > atalho do celular > aviso de script (fora do Modo Jogo) > prévia das janelas de um app (só no Modo Dock) > bateria, uso, resumo e impressora (no Modo Dock esses quatro viram trecho ao lado do Neko; "terminou" sem próximo também) > celular vendo a tela > novidades da versão (fora do Modo Jogo)
function resolveCard(i: SurfaceInput): CardKind | null {
  const dock = i.layout === 'dock'
  const asking = i.request !== 'none'
  if (i.remotePower) return 'remotePower'
  if (i.altTab) return 'altTab'
  if (i.menu && !asking) return 'menu'
  if (i.appMenu && !asking) return 'appMenu'
  if (i.trayMenu && !asking) return 'trayMenu'
  if (i.powerMenu && !asking) return 'powerMenu'
  if (i.dockOverflow && !asking) return 'dockOverflow'
  if (i.open) return 'panel'
  if (!i.game && asking) return i.request === 'question' ? 'question' : 'permission'
  if (i.keyOsd) return 'volume'
  if (i.phoneClip) return 'phoneClip'
  if (i.screenshot && !i.game) return 'screenshot'
  if (i.gameAsk && !i.game) return 'gameAsk'
  if (i.phoneInbox) return 'phoneInbox'
  if (!i.game && i.done !== 'none' && !(dock && i.done === 'plain')) return 'done'
  if (i.meeting) return 'meeting'
  if (i.reminder && !i.game) return 'reminder'
  if (!i.game && i.sent && !dock) return 'sent'
  if (i.focusDone) return 'focus'
  if (i.held) return 'held'
  if (i.vpnGame && !dock) return 'vpnGame' // no Modo Dock vira trecho ao lado do Neko (resolveDockNotice)
  if (i.shortcutCard) return 'shortcut'
  if (i.scriptNotice && !i.game) return 'scriptNotice'
  const news = i.news && !i.game ? 'news' : null
  if (dock) return i.appPeek ? 'appPeek' : i.screenCard ? 'screenView' : news
  if (i.battery) return 'battery'
  if (i.usage) return 'usage'
  if (i.summary) return 'summary'
  if (i.printer) return 'printer'
  if (i.screenCard) return 'screenView'
  return news
}

function resolveDockNotice(i: SurfaceInput): DockNoticeKind | null {
  if (i.layout !== 'dock') return null
  if (i.vpnGame) return 'vpnGame'
  if (!i.game && i.done === 'plain') return 'done'
  if (!i.game && i.sent) return 'sent'
  if (i.battery) return 'battery'
  if (i.usage) return 'usage'
  if (i.summary) return 'summary'
  if (i.printer) return 'printer'
  return null
}

export function resolveSurface(input: SurfaceInput): Surface {
  const i = hushed(input)
  const card = resolveCard(i)
  const dockNotice = resolveDockNotice(i)
  if (i.layout === 'notch') {
    // Modo fino: só a linha. O foco (ou o timer) rodando, o Modo Jogo e a tela vista precisam do chip da faixa (contagem, FPS, "Tela vista"), então a faixa fica
    if (i.thin && !i.game && !i.focusRunning && !i.screenView) return { rest: 'thin', card, dockNotice, dockVisible: false }
    const neko = i.variant.notch === 'neko' && !i.game && !i.focusRunning && !i.claudeActive && !i.floating && !i.dragging && !i.screenView
    return { rest: neko ? 'neko' : 'strip', card, dockNotice, dockVisible: false }
  }
  // Modo Dock: Claude trabalhando não mostra o dock (o humor aparece só na cor do Neko)
  // (Modo fino: o dock cheio não fica à mostra em repouso, só o Neko sentado, como no Dock · Neko)
  const dockVisible = (i.variant.dock === 'full' && !i.thin) || card !== null || dockNotice !== null || i.game || i.focusRunning || i.dockPeek || i.attention || i.screenView
  return { rest: dockVisible ? 'dock' : 'neko', card, dockNotice, dockVisible }
}
