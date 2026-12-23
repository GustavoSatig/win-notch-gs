// Quem mostra o quê no modo "Os dois": cada cartão (aviso, menu, painel) tem um dono, a janela do notch (em cima) ou a do dock (embaixo).
// Funções puras (só import type): rodam também no node --test (tools/testes/superficie-dupla.test.mjs). Tabela: docs/planos/notch-e-dock-juntos.md §3.2
import type { ClosedItems, LayoutMode } from './settings'
import { resolveSurface, type CardKind, type Surface, type SurfaceInput } from './surface'

/** As duas janelas do modo "Os dois" (mesmo valor do `surface` das mensagens ao host) */
export type SurfaceId = 'notch' | 'dock'

/**
 * Dono de cada cartão. `opened` = onde o usuário abriu (clique, mouse ou tecla): o painel e os menus que existem nos dois lados.
 * Record: um CardKind novo sem dono não compila
 */
type Owner = SurfaceId | 'opened'
const OWNER: Record<CardKind, Owner> = {
  // avisos do Claude, do celular e do sistema: sempre em cima
  permission: 'notch',
  question: 'notch',
  done: 'notch',
  meeting: 'notch',
  sent: 'notch',
  focus: 'notch',
  vpnGame: 'notch',
  volume: 'notch',
  phoneClip: 'notch',
  battery: 'notch',
  usage: 'notch',
  summary: 'notch',
  printer: 'notch',
  remotePower: 'notch',
  altTab: 'notch',
  screenView: 'notch',
  shortcut: 'notch',
  phoneInbox: 'notch',
  // do dock: menu do app, do "^" e prévia das janelas só nascem de um ícone dele
  appMenu: 'dock',
  trayMenu: 'dock',
  appPeek: 'dock',
  // onde foi pedido: o menu rápido (botão direito), o menu de energia (⏻ ou ⊞) e o painel
  menu: 'opened',
  powerMenu: 'opened',
  panel: 'opened',
}

/** Todos os tipos de cartão (o teste confere que não falta nenhum do `CardKind`) */
export const CARD_KINDS = Object.keys(OWNER) as CardKind[]

/** Em qual janela o cartão aparece em "Os dois"; `openedAt` = onde foi aberto (vale só para menu, powerMenu e painel) */
export function cardOwner(card: CardKind, openedAt: SurfaceId): SurfaceId {
  const owner = OWNER[card]
  return owner === 'opened' ? openedAt : owner
}

/** Janela que abre cada destino pedido pelas teclas Win: Win, Win+S, Win+B e Win+Tab no dock; Win+N (avisos) e Win+A (controles) no notch */
export function partSurface(part: string): SurfaceId {
  return part === 'notices' || part === 'device' ? 'notch' : 'dock'
}

/** O que a entrada de `resolveSurfaces` precisa a mais que a de `resolveSurface`: o modo escolhido pode ser "Os dois" */
export type SurfacesInput = Omit<SurfaceInput, 'layout'> & { layout: LayoutMode }

const NO_SURFACE: Surface = { rest: 'strip', card: null, dockNotice: null, dockVisible: false }

/**
 * As duas superfícies de uma vez. Só notch: `notch` é a de sempre e `dock` fica vazia; só dock: o contrário.
 * "Os dois": o notch resolve como no Modo Notch (faixa, sem Neko), com só os cartões dele; o dock fica sempre à mostra e leva
 * os cartões dele (menu e prévia de um ícone, menu rápido e painel pedidos ali). Um pedido do Claude no notch não tira o menu do dock.
 */
export function resolveSurfaces(input: SurfacesInput, panelAt: SurfaceId, menuAt: SurfaceId): { notch: Surface; dock: Surface } {
  if (input.layout === 'notch') return { notch: resolveSurface({ ...input, layout: 'notch' }), dock: NO_SURFACE }
  if (input.layout === 'dock') return { notch: NO_SURFACE, dock: resolveSurface({ ...input, layout: 'dock' }) }
  // Os dois. O que é do dock não conta no notch: nada de ícone piscando, prévia nem menu de app por lá
  const notch = resolveSurface({
    ...input,
    layout: 'notch',
    variant: { notch: 'strip', dock: 'full' },
    open: input.open && panelAt === 'notch',
    menu: input.menu && menuAt === 'notch',
    powerMenu: input.powerMenu && menuAt === 'notch',
    appMenu: false,
    trayMenu: false,
    appPeek: false,
    attention: false,
    dockPeek: false,
  })
  // Dock: a mesma ordem de hoje (menus, painel, prévia). Pedido do Claude e avisos não entram: são do notch
  const card: CardKind | null =
    input.menu && menuAt === 'dock'
      ? 'menu'
      : input.appMenu
        ? 'appMenu'
        : input.trayMenu
          ? 'trayMenu'
          : input.powerMenu && menuAt === 'dock'
            ? 'powerMenu'
            : input.open && panelAt === 'dock'
              ? 'panel'
              : input.appPeek
                ? 'appPeek'
                : null
  return { notch, dock: { rest: 'dock', card, dockNotice: null, dockVisible: true } }
}

/**
 * O que cada janela mostra em repouso em "Os dois" (padrão provisório até a parte 3 trazer a lista de itens do Gustavo):
 * o notch fica com os chips e a hora (sem o Neko, que mora no dock); o dock fica sem chip nenhum nem hora, só Neko, apps, bandeja e status.
 * Assim o que não aparece numa janela não roda nela: o relógio com segundos, o CPU e RAM e o uso da IA existem uma vez só
 */
export function itemsForSurface(items: ClosedItems, at: SurfaceId): ClosedItems {
  if (at === 'notch') return { ...items, mascot: false }
  return { ...items, mascot: false, time: false, seconds: false, media: false, limit: false, system: false, queue: false, fps: false, usage: false, agents: false, battery: false }
}
