// Modos do notch: escondido (exibição dinâmica) | fechado | linha do Modo fino | pedido de permissão | pergunta do Claude | aviso de "terminou" |
// reunião daqui a pouco | item da fila mandado sozinho | foco acabou | bateria baixa de um acessório | uso da IA alto | resumo da partida | menu do botão direito |
// menu de um app do dock | menu do "^" do dock (apps em segundo plano) | prévia das janelas de um app do dock | painel aberto
export type Mode = 'hidden' | 'closed' | 'thin' | 'permission' | 'question' | 'done' | 'meeting' | 'reminder' | 'sent' | 'focus' | 'held' | 'vpnGame' | 'volume' | 'phoneClip' | 'screenshot' | 'gameAsk' | 'battery' | 'usage' | 'summary' | 'printer' | 'remotePower' | 'altTab' | 'screenView' | 'shortcut' | 'scriptNotice' | 'news' | 'phoneInbox' | 'menu' | 'appMenu' | 'trayMenu' | 'powerMenu' | 'dockOverflow' | 'appPeek' | 'open'
// Tamanhos em px de CSS (o host converte para pixels físicos com a escala de DPI)
export const QUESTION_MAX_H = 360 // teto do aviso de pergunta (a pergunta rola dentro dele)
export const SIZES: Record<Mode, { w: number; h: number; r: number }> = {
  hidden: { w: 30, h: 22, r: 0 }, // mascote pendurado no topo (exibição dinâmica, nada acontecendo)
  closed: { w: 148, h: 34, r: 15 },
  thin: { w: 120, h: 6, r: 3 }, // Modo fino: a linha no topo (ilha solta: THIN_ISLAND)
  permission: { w: 660, h: 62, r: 24 },
  question: { w: 680, h: 140, r: 26 }, // altura real: medida pelo próprio aviso (QuestionPeek)
  done: { w: 460, h: 54, r: 22 }, // com prompt na fila: DONE_NEXT_W
  meeting: { w: 600, h: 58, r: 22 },
  reminder: { w: 520, h: 54, r: 22 }, // lembrete vencido: texto, 5 min, 15 min e Feito (o canto de baixo à esquerda fica livre para o contador da pilha)
  sent: { w: 520, h: 54, r: 22 },
  focus: { w: 440, h: 54, r: 22 }, // foco ou pausa acabou: texto e dois botões
  held: { w: 520, h: 54, r: 22 }, // o que ficou retido no silêncio (20 s, com o botão Ver)
  vpnGame: { w: 440, h: 54, r: 22 }, // o Modo Jogo ligou com VPN ligada (6 s)
  volume: { w: 300, h: 46, r: 22 }, // aviso das teclas de volume e mudo
  phoneClip: { w: 380, h: 46, r: 22 }, // o texto que o celular mandou já está na área de transferência (3 s, sem botões)
  screenshot: { w: 600, h: 76, r: 24 }, // print novo: miniatura, Copiar caminho, Celular e Abrir (8 s)
  gameAsk: { w: 460, h: 76, r: 24 }, // a FACEIT veio para a frente: "Vai jogar?" com [Ligar Modo Jogo] e × (12 s)
  battery: { w: 470, h: 54, r: 22 },
  usage: { w: 520, h: 54, r: 22 },
  summary: { w: 540, h: 58, r: 22 },
  printer: { w: 500, h: 54, r: 22 },
  remotePower: { w: 460, h: 54, r: 22 }, // contagem de energia pedida pelo celular (com o botão Cancelar)
  altTab: { w: 892, h: 132, r: 26 }, // faixa do Alt+Tab (tamanho real: altTabSize, pela janela e pela quantidade de janelas)
  screenView: { w: 440, h: 54, r: 22 }, // o celular está vendo a tela
  shortcut: { w: 440, h: 54, r: 22 }, // um atalho do celular começou (3 s)
  scriptNotice: { w: 520, h: 54, r: 22 }, // aviso vindo de script (6 s, só com o ×)
  news: { w: 520, h: 54, r: 22 }, // o notch foi atualizado (30 s, com o botão Ver)
  phoneInbox: { w: 600, h: 58, r: 22 }, // link ou arquivo mandado pelo celular
  menu: { w: 286, h: 54, r: 22 }, // com "Voltar pro centro": MENU_MOVED_W
  appMenu: { w: 320, h: 240, r: 22 }, // menu do botão direito num app do dock (altura real: pelo conteúdo)
  trayMenu: { w: 320, h: 240, r: 22 }, // menu do "^" do dock (altura real: pelo conteúdo, trayMenuHeight)
  powerMenu: { w: 320, h: 300, r: 22 }, // menu do botão direito no ⊞ do dock (altura real: powerMenuHeight)
  dockOverflow: { w: 272, h: 88, r: 22 }, // apps que não couberam na barra do dock (tamanho real: dockOverflowSize)
  appPeek: { w: 320, h: 150, r: 22 }, // prévia das janelas de um app do dock (tamanho real: dockPeekSize)
  open: { w: 760, h: 310, r: 30 },
}
// Modos com botões na tela: passar o mouse não abre o painel por cima deles
export const NO_AUTO_OPEN: readonly Mode[] = ['permission', 'question', 'menu', 'appMenu', 'trayMenu', 'powerMenu', 'dockOverflow', 'appPeek', 'focus', 'volume', 'phoneClip', 'summary', 'printer', 'screenView', 'phoneInbox', 'meeting', 'reminder', 'held', 'remotePower', 'altTab', 'scriptNotice', 'screenshot', 'gameAsk', 'news']
const MENU_MOVED_W = 432
const MENU_BAR_W = 120 // item "Virar dock" / "Virar notch"
const MENU_SCREEN_W = 120 // item "Outra tela" (só com mais de uma tela)
const MENU_GAME_W = 116 // item "Modo Jogo" (só com a capacidade gameMode: sem ela, no Linux, o menu encolhe)
const MENU_ICON_W = 38 // "Voltar pro centro" e "Virar dock/notch" só com ícone (com mais de uma tela); o Modo fino e o silêncio sempre
export const DONE_NEXT_W = 640
export const CLOSED_MIN_W = 64
/** Modo fino com o notch solto da borda (ilha): um traço curto e um pouco mais alto, para dar para pegar e arrastar */
export const THIN_ISLAND = { w: 56, h: 8, r: 4 }
/** Modo fino: o mouse parado na linha abre o painel depois disto (a linha não tem conteúdo, então não precisa esperar como o notch cheio) */
export const THIN_WAKE_MS = 320

// Largura do menu rápido (botão direito): cresce com os itens que existem agora
export function quickMenuWidth(o: { multipleScreens: boolean; moved: boolean; canLayout: boolean; canGame?: boolean }): number {
  // + 2 × MENU_ICON_W: os itens "Modo fino" e "Silêncio" (só o ícone) existem sempre; canGame ausente conta como com Modo Jogo
  return 2 * MENU_ICON_W - (o.canGame === false ? MENU_GAME_W : 0) + (o.multipleScreens
    ? SIZES.menu.w + MENU_SCREEN_W + (o.moved ? MENU_ICON_W : 0) + (o.canLayout ? MENU_ICON_W : 0)
    : (o.moved ? MENU_MOVED_W : SIZES.menu.w) + (o.canLayout ? MENU_BAR_W : 0))
}
