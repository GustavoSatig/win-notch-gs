// Dock: o notch fechado como barra de tarefas. Tipos das mensagens do host (dock.ps1) e das ações da interface
import { appBadge, badgeLabel } from './dock-badge'
import type { KeyboardState } from './device'
import { MENU_HEADER_H, MENU_ROW_H } from './menu-confirm'
import { vpnCountText } from './vpn'

/** Uma janela aberta de um app do dock (mais recente primeiro dentro do app) */
export interface DockWindow {
  id: string
  title: string
  minimized: boolean
  /** pedindo atenção (piscando na barra) */
  flashing: boolean
}

/** Um app do dock: fixado, aberto ou os dois; as janelas do mesmo app ficam agrupadas */
export interface DockApp {
  /** 'aumid:<AUMID>' ou 'exe:<caminho do .exe em minúsculas>' */
  key: string
  name: string
  /** chave 'app:<parsing>' (o mesmo esquema do Send-AppIcons); o ícone chega por 'image' e fica em lib/app-icons */
  icon: string | null
  pinned: boolean
  /** id do app fixado em apps.json (para desafixar); null se não está fixado */
  pinId: string | null
  /** dá para abrir outra instância (o app tem entrada no Menu Iniciar) */
  launchable: boolean
  windows: DockWindow[]
}

/** Estado do sistema nos ícones de status do dock */
export interface DockStatus {
  net: 'wifi' | 'cable' | 'none'
  /** 0 a 100; null = sem leitura */
  volume: number | null
  muted: boolean
  /** 0 a 100; null = sem bateria */
  battery: number | null
  charging: boolean
  /** layouts do teclado e o da janela em primeiro plano; ausente com um layout só (ou fora do Windows) */
  kb?: KeyboardState
  /** VPNs de cliente ligadas (sem o Tailscale); ausente = nenhuma (o cadeado só aparece com `vpn > 0`) */
  vpn?: number
}

export type DockWindowAction = 'focus' | 'minimize' | 'close'

// ---------- Medidas e textos do dock (interface) ----------

/** Largura máxima do dock em px de CSS (a janela do host tem 900) */
export const DOCK_MAX_W = 800
/** Vaga de um app: ícone de 22 px com folga */
export const DOCK_SLOT_W = 32
/** Mínimo de vagas, mesmo com o resto do dock largo */
export const DOCK_MIN_SLOTS = 4
/** Aviso ao lado do Neko: até 260 px, nunca menos que 110 */
export const DOCK_NOTICE_MAX_W = 260
export const DOCK_NOTICE_MIN_W = 110
/** Altura e raio do dock (a base do Modo Dock) */
export const DOCK_H = 40
export const DOCK_R = 18
/** Folga entre o dock e a borda de baixo da tela */
export const DOCK_BASE_GAP = 6
/** Vão entre o dock e o cartão em cima dele (aviso, menu ou painel) */
export const DOCK_CARD_GAP = 8
/** Área clicável a mais em cada lateral do dock */
export const DOCK_SIDE_HIT = 12
/** Borda da tela onde o dock fica: embaixo (flutuando, a 6 px) ou no topo (colado, com as curvas do notch) */
export type DockEdge = 'bottom' | 'top'
/** Teto do cartão de pergunta no Modo Dock (a janela tem 420 de altura; no Modo Notch o teto é 360) */
export const DOCK_QUESTION_MAX_H = 320
/** Menu do botão direito num app */
export const DOCK_MENU_W = 320
export const DOCK_MENU_MAX_H = 380
export const DOCK_MENU_MAX_WINDOWS = 4

/** Folga que a janela do host guarda em volta do dock (as curvas): 900 de janela = 880 úteis */
export const DOCK_WINDOW_MARGIN = 20

/** Largura máxima do dock numa janela de viewW px de CSS: os 800 de sempre, ou menos se a janela for menor (tamanho G: 782) */
export function dockMaxWidth(viewW: number): number {
  return Math.min(DOCK_MAX_W, viewW - DOCK_WINDOW_MARGIN)
}

/** Quantas vagas ficam à vista: o que sobra da largura máxima (maxWidth) depois do resto do dock (chrome); os demais vão para o cartão do "…" (lib/dock-overflow.ts), que ocupa uma das vagas */
export function dockSlots(count: number, chromeWidth: number, maxWidth = DOCK_MAX_W): { shown: number } {
  const fit = Math.floor((maxWidth - chromeWidth) / DOCK_SLOT_W)
  return { shown: Math.min(count, Math.max(DOCK_MIN_SLOTS, fit)) }
}

/** Win+1…9: quantas vagas de app o atalho alcança (a vaga tem de estar à vista, sem rolar; o teclado só tem 9 dígitos) */
export const DOCK_DIGIT_MAX = 9

/** Quantas das vagas à vista valem para Win+1…9 (é o que a interface conta ao host: o gancho só engole o dígito se a vaga existe) */
export function digitSlotCount(shown: number): number {
  return Math.max(0, Math.min(DOCK_DIGIT_MAX, Math.floor(shown)))
}

/** O app da vaga `index` (1…9) de Win+1…9: na ordem em que a barra mostra, só entre as vagas à vista; fora disso, nada */
export function slotApp<T>(list: T[], shown: number, index: number): T | undefined {
  if (!Number.isInteger(index) || index < 1 || index > digitSlotCount(shown)) return undefined
  return list[index - 1]
}

/** Como o app aparece na barra: sem janela, em foco, aberto ou só minimizado */
export type DockIndicator = 'none' | 'focus' | 'open' | 'minimized'

export function dockIndicator(app: DockApp, foreground: string | null): DockIndicator {
  if (!app.windows.length) return 'none'
  if (foreground === app.key) return 'focus'
  return app.windows.every((w) => w.minimized) ? 'minimized' : 'open'
}

export const dockFlashing = (app: DockApp) => app.windows.some((w) => w.flashing)

// ---------- Abrindo um app (retorno ao clicar num fixado fechado) ----------

/** Quanto tempo o dock espera a janela de um app que acabou de ser aberto (Steam e Discord levam segundos); passado isso, o ponto some */
export const LAUNCH_TIMEOUT_MS = 12000

/** Apps "abrindo": chave do app → instante (ms) em que o clique armou o estado */
export type LaunchState = Readonly<Record<string, number>>

/** Arma o estado "abrindo" do app clicado. Só vale com o app sem janelas (com janela o clique foca ou minimiza, não abre); já armado, mantém o instante de antes (o prazo não se estende) */
export function startLaunch(state: LaunchState, app: DockApp | undefined, now: number): LaunchState {
  if (!app || app.windows.length > 0 || app.key in state) return state
  return { ...state, [app.key]: now }
}

/** Tira do estado o que já não está abrindo: o app ganhou janela, saiu da lista ou passou o prazo. Nada a tirar = devolve o mesmo objeto */
export function settleLaunch(state: LaunchState, apps: DockApp[], now: number): LaunchState {
  const byKey = new Map(apps.map((a) => [a.key, a]))
  let next: Record<string, number> | null = null
  for (const [key, since] of Object.entries(state)) {
    const app = byKey.get(key)
    if (app && app.windows.length === 0 && now - since < LAUNCH_TIMEOUT_MS) continue
    next ??= { ...state }
    delete next[key]
  }
  return next ?? state
}

/** Quando o estado precisa ser conferido de novo: ms até o prazo do mais antigo (null = ninguém abrindo) */
export function launchWait(state: LaunchState, now: number): number | null {
  const times = Object.values(state)
  if (!times.length) return null
  return Math.max(0, Math.min(...times) + LAUNCH_TIMEOUT_MS - now)
}

/** Dica ao passar o mouse: "Nome · 3 novas · 2 janelas" (as novas vêm do número no título ou, sem ele, das notificações pendentes `toastCount`) */
export function dockAppTitle(app: DockApp, toastCount = 0): string {
  const n = app.windows.length
  const { count } = appBadge(app, toastCount)
  const news = count === null ? '' : ` · ${badgeLabel(count)} ${count === 1 ? 'nova' : 'novas'}`
  if (!n) return `${app.name}${news}`
  return `${app.name}${news} · ${n} ${n === 1 ? 'janela' : 'janelas'}`
}

// ---------- Recentes no menu do app (jump list do Windows) ----------

/** Um item da seção "Recentes" do menu de um app (nome só para a tela; o host nunca manda caminho) */
export interface DockJumpItem {
  /** opaco: só vale para dockJumpOpen, junto com a chave do app, enquanto o host guarda a última lista */
  id: string
  name: string
  /** chave 'app:jump:<tipo>' (o ícone chega por 'image' e fica em lib/app-icons); null = sem ícone */
  icon: string | null
}

/** No máximo 5 recentes por app; cada linha tem a altura das linhas dos menus (28 px) */
export const DOCK_JUMP_MAX = 5
export const DOCK_JUMP_ROW_H = MENU_ROW_H
const DOCK_JUMP_LABEL_H = 16 // o rótulo "Recentes"
const DOCK_JUMP_NAME_MAX = 200
const DOCK_JUMP_ID_MAX = 64
const DOCK_MENU_PAD = 16 // p-2 em volta
const DOCK_MENU_GAP = 4 // gap-1 entre os filhos do menu
const DOCK_MENU_EXTRA_H = 12 // "e mais N janelas"

/** O que o host mandou em `dockJumpList.items` → itens seguros para a tela: até 5, `id` e `name` em texto não vazio (nome sem caracteres de controle e com no máximo 200), ícone só se for chave 'app:'. Lixo vira lista vazia */
export function parseDockJumpItems(value: unknown): DockJumpItem[] {
  if (!Array.isArray(value)) return []
  const out: DockJumpItem[] = []
  const seen = new Set<string>()
  for (const raw of value) {
    if (out.length >= DOCK_JUMP_MAX) break
    if (typeof raw !== 'object' || raw === null) continue
    const { id, name, icon } = raw as Record<string, unknown>
    if (typeof id !== 'string' || !id || id.length > DOCK_JUMP_ID_MAX || seen.has(id)) continue
    if (typeof name !== 'string') continue
    // eslint-disable-next-line no-control-regex -- o nome do arquivo pode trazer caracteres de controle: nenhum chega à tela
    const clean = name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, DOCK_JUMP_NAME_MAX)
    if (!clean) continue
    seen.add(id)
    out.push({ id, name: clean, icon: typeof icon === 'string' && icon.startsWith('app:') ? icon : null })
  }
  return out
}

/** Altura do conteúdo do menu sem o teto: filhos em coluna com vão de 4 (cabeçalho, uma linha por janela, "e mais N", rótulo e linhas dos recentes, linha de ações) */
function menuContentHeight(app: DockApp, jumpRows: number): number {
  const rows = Math.min(app.windows.length, DOCK_MENU_MAX_WINDOWS)
  const extra = app.windows.length > DOCK_MENU_MAX_WINDOWS ? DOCK_MENU_EXTRA_H : 0
  const jump = Math.max(0, Math.min(Math.floor(jumpRows) || 0, DOCK_JUMP_MAX))
  const children = 2 + rows + (extra ? 1 : 0) + (jump ? 1 + jump : 0)
  const body = MENU_HEADER_H + rows * MENU_ROW_H + extra + (jump ? DOCK_JUMP_LABEL_H + jump * DOCK_JUMP_ROW_H : 0) + MENU_ROW_H
  return DOCK_MENU_PAD + body + (children - 1) * DOCK_MENU_GAP
}

/** Altura do menu de um app (em px de CSS): título, janelas (até 4), recentes (até 5) e uma linha de ações (Nova janela, Fixar, Fechar) */
export function dockMenuHeight(app: DockApp, jumpRows = 0): number {
  return Math.min(DOCK_MENU_MAX_H, menuContentHeight(app, jumpRows))
}

/** Quantas linhas de recentes cabem no menu deste app: até 5 e o que a altura da janela deixa (o menu fica dentro da região do cartão); nem uma linha cabendo = 0 (a seção não aparece) */
export function dockJumpFit(app: DockApp, count: number, view: { h: number }): number {
  const maxH = Math.min(DOCK_MENU_MAX_H, peekMaxH(view))
  let rows = Math.min(Math.max(0, Math.floor(count) || 0), DOCK_JUMP_MAX)
  while (rows > 0 && menuContentHeight(app, rows) > maxH) rows--
  return rows
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** "qui 04/12" */
export function dockDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${WEEKDAYS[d.getDay()]} ${p(d.getDate())}/${p(d.getMonth() + 1)}`
}

/** Dica dos ícones de status */
export function dockStatusTitle(s: DockStatus): string {
  const net = s.net === 'wifi' ? 'Wi-Fi' : s.net === 'cable' ? 'Cabo' : 'Sem rede'
  const vol = s.volume === null ? '' : s.muted ? ' · som mudo' : ` · som ${s.volume}%`
  const bat = s.battery === null ? '' : ` · bateria ${s.battery}%${s.charging ? ' (carregando)' : ''}`
  const wheel = s.volume === null ? '' : ' · roda do mouse: volume'
  const vpn = vpnCountText(s.vpn ?? 0)
  return `${net}${vol}${bat}${vpn ? ` · ${vpn}` : ''}\nClique para abrir a aba Controle${wheel}`
}

/** Passo do volume por clique da roda do mouse (pontos percentuais) */
export const VOLUME_WHEEL_STEP = 2

/** Volume depois de um passo da roda: para cima (deltaY < 0) sobe, para baixo desce; fica entre 0 e 100. Sem movimento (0) não muda */
export function nextVolume(volume: number, deltaY: number): number {
  const step = deltaY < 0 ? VOLUME_WHEEL_STEP : deltaY > 0 ? -VOLUME_WHEEL_STEP : 0
  return Math.max(0, Math.min(100, Math.round(volume) + step))
}

/** Rótulo do layout atual do teclado ("ABNT", "US"); '?' se o host não disse qual é */
export function dockKeyboardLabel(kb: KeyboardState): string {
  return kb.layouts.find((l) => l.id === kb.current)?.label ?? '?'
}

/** Id do próximo layout da lista (volta ao primeiro depois do último); null com menos de dois layouts. Layout atual desconhecido = o primeiro */
export function nextLayout(kb: KeyboardState): string | null {
  if (kb.layouts.length < 2) return null
  const at = kb.layouts.findIndex((l) => l.id === kb.current)
  return kb.layouts[(at + 1) % kb.layouts.length].id
}

/** Arquivo arrastado parado sobre um app do dock: depois disto a janela dele vem para a frente */
export const DRAG_FOCUS_MS = 600

// ---------- Reordenar os fixados arrastando o ícone (ponteiro, sem o arrastar nativo do navegador) ----------

/** Quanto o ponteiro anda (px) antes de o clique virar arrasto */
export const PIN_DRAG_THRESHOLD = 6
/** Depois de soltar, o clique que o navegador ainda manda é ignorado por este tempo */
export const PIN_DRAG_CLICK_GUARD_MS = 150
/** Depois de soltar, a ordem nova fica na tela até o host responder (ou por no máximo isto, se ele recusar) */
export const PIN_MOVE_GUARD_MS = 1500

/** Chaves dos fixados com `from` movido para antes de `before` (null = fim). Chave desconhecida, antes de si mesmo ou já nessa posição: devolve a mesma lista */
export function reorderPinned(keys: string[], from: string, before: string | null): string[] {
  const at = keys.indexOf(from)
  if (at < 0 || before === from) return keys
  const target = before === null ? -1 : keys.indexOf(before)
  if (before !== null && target < 0) return keys
  const rest = keys.filter((k) => k !== from)
  const to = before === null ? rest.length : rest.indexOf(before)
  if (to === at) return keys
  return [...rest.slice(0, to), from, ...rest.slice(to)]
}

/** Posição final (índice na lista) do ícone arrastado de `from` por `dx` px: anda de vaga em vaga e fica dentro da lista */
export function dragTarget(from: number, dx: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(dx / DOCK_SLOT_W)))
}

/** Quanto a vaga `index` anda (px) para abrir espaço enquanto a vaga `from` é arrastada até a posição `to` */
export function dragShift(index: number, from: number, to: number): number {
  if (index === from) return 0
  if (from < to && index > from && index <= to) return -DOCK_SLOT_W
  if (from > to && index >= to && index < from) return DOCK_SLOT_W
  return 0
}

/**
 * O que mandar ao host quando o ícone da vaga `from` é solto na vaga `to` da lista que está na tela:
 * `before` = o próximo fixado depois dele na ordem nova (null = depois do último fixado).
 * null quando a ordem dos fixados não muda (soltou no lugar, ou só passou por cima de apps abertos não fixados).
 */
export function pinMoveFor(list: DockApp[], from: number, to: number): { key: string; before: string | null } | null {
  const dragged = list[from]
  if (!dragged?.pinned || to < 0 || to >= list.length) return null
  const order = list.map((a) => a.key)
  order.splice(from, 1)
  order.splice(to, 0, dragged.key)
  const pinned = new Set(list.filter((a) => a.pinned).map((a) => a.key))
  const before = order.slice(to + 1).find((k) => pinned.has(k)) ?? null
  const keys = list.filter((a) => a.pinned).map((a) => a.key)
  return reorderPinned(keys, dragged.key, before) === keys ? null : { key: dragged.key, before }
}

/** A lista do host (fixados primeiro, na ordem do apps.json) com os fixados na ordem `keys`: o que a tela mostra até o host confirmar */
export function applyPinOrder(apps: DockApp[], keys: string[]): DockApp[] {
  const pinned = new Map(apps.filter((a) => a.pinned).map((a) => [a.key, a]))
  const ordered = keys.flatMap((k) => pinned.get(k) ?? [])
  return ordered.length === pinned.size ? [...ordered, ...apps.filter((a) => !a.pinned)] : apps
}

/** Ordem dos apps na barra: com "Abertos primeiro" os que têm janela vêm antes dos fechados (a ordem dentro de cada grupo não muda); sem ela, a ordem do host */
export function dockOrder(apps: DockApp[], openFirst: boolean): DockApp[] {
  if (!openFirst) return apps
  return [...apps.filter((a) => a.windows.length > 0), ...apps.filter((a) => a.windows.length === 0)]
}

// ---------- Prévia das janelas de um app (cartão que abre ao parar o mouse no ícone) ----------

/** Mouse parado no ícone até a prévia abrir; troca de app com a prévia aberta; saída do ícone até fechar */
export const PEEK_OPEN_MS = 450
export const PEEK_SWITCH_MS = 80
export const PEEK_LEAVE_MS = 300
/** Lista: no máximo 6 linhas de 28 px (o resto vira "e mais N janelas") */
export const PEEK_MAX_ROWS = 6
export const PEEK_MIN_ROWS = 3
export const PEEK_ROW_H = 28
/** Blocos lado a lado (com miniatura): até 4, de 168 px com miniatura de 168 x 105 */
export const PEEK_TILE_W = 168
export const PEEK_THUMB_H = 105
export const PEEK_MAX_TILES = 4
/** Depois de pedir para fechar uma janela pela prévia, a linha fica "fechando…" até a janela sair da lista ou por no máximo isto (o app pode ter perguntado "Salvar?") */
export const PEEK_CLOSE_GUARD_MS = 2500
const PEEK_PAD = 16 // p-2 em volta
const PEEK_HEAD_H = 30
const PEEK_GAP = 4
const PEEK_MORE_H = 16
const PEEK_TILE_GAP = 8
const PEEK_TILE_HEAD_H = 24

/** Um item da prévia; 'kind' deixa espaço para abas do navegador no futuro */
export interface PeekItem {
  kind: 'window'
  id: string
  title: string
  minimized: boolean
  flashing: boolean
}

/** Itens da prévia na ordem do host (a janela mais recente primeiro) */
export function dockPeekItems(app: DockApp): PeekItem[] {
  return app.windows.map((w) => ({ kind: 'window', id: w.id, title: w.title, minimized: w.minimized, flashing: w.flashing }))
}

/** Blocos lado a lado só com miniatura e de 1 a 4 janelas; senão, lista */
export function dockPeekLayout(app: DockApp, thumbs: boolean): 'list' | 'tiles' {
  const n = app.windows.length
  return thumbs && n >= 1 && n <= PEEK_MAX_TILES ? 'tiles' : 'list'
}

/** Altura máxima de um cartão em cima do dock (a janela menos a folga de baixo, o dock, o vão e a margem do brilho) */
const peekMaxH = (view: { h: number }) => view.h - DOCK_BASE_GAP - DOCK_H - DOCK_CARD_GAP - 30
const listHeight = (rows: number, count: number) => PEEK_PAD + PEEK_HEAD_H + PEEK_GAP + rows * PEEK_ROW_H + (count > rows ? PEEK_GAP + PEEK_MORE_H : 0)

/** Lista da prévia dentro de uma altura máxima: até 6 linhas, menos se não couber (piso de 3); h = altura do cartão */
export function peekListFit(count: number, maxH: number): { rows: number; h: number } {
  let rows = Math.min(count, PEEK_MAX_ROWS)
  while (rows > PEEK_MIN_ROWS && listHeight(rows, count) > maxH) rows--
  return { rows, h: listHeight(rows, count) }
}

/** Quantas linhas a lista mostra: até 6, menos se a altura não couber na janela (piso de 3) */
export function dockPeekRows(count: number, view: { h: number }): number {
  return peekListFit(count, peekMaxH(view)).rows
}

/** Coluna das abas do navegador à direita da prévia: 232 px de largura, linhas de 24 px, na altura mínima dos blocos (149 px) */
export const PEEK_TABS_W = 232
export const PEEK_TAB_ROW_H = 24
const PEEK_TABS_GAP = 8 // vão entre o conteúdo de sempre e a coluna
const PEEK_TABS_MIN_H = PEEK_PAD + PEEK_TILE_HEAD_H + PEEK_GAP + PEEK_THUMB_H // 149

/** Largura do cartão sem a coluna das abas e sem o teto da janela (a de hoje, antes do `Math.min` com a janela) */
function peekBaseWidth(app: DockApp, thumbs: boolean): number {
  const n = app.windows.length
  return dockPeekLayout(app, thumbs) === 'tiles' ? PEEK_PAD + n * PEEK_TILE_W + (n - 1) * PEEK_TILE_GAP : DOCK_MENU_W
}

/** Cabe a coluna das abas à direita? Só se o cartão inteiro (sem o teto) mais o vão e a coluna ficarem dentro da janela (menos 60 px de margem). Em M cabem 1 a 3 blocos; em G, 1 e 2; a lista cabe nos dois */
export function peekTabsFit(app: DockApp, thumbs: boolean, view: { w: number; h: number }): boolean {
  return peekBaseWidth(app, thumbs) + PEEK_TABS_GAP + PEEK_TABS_W <= view.w - 60
}

/** Tamanho do cartão da prévia em px de CSS. Com `withTabs` (a lista de abas chegou) e espaço, o cartão alarga 240 px e fica pelo menos tão alto quanto os blocos (149 px, dentro do teto de altura); sem espaço, igual ao de hoje */
export function dockPeekSize(app: DockApp, thumbs: boolean, view: { w: number; h: number }, withTabs = false): { w: number; h: number } {
  const n = app.windows.length
  const base =
    dockPeekLayout(app, thumbs) === 'tiles'
      ? { w: Math.min(PEEK_PAD + n * PEEK_TILE_W + (n - 1) * PEEK_TILE_GAP, view.w - 60), h: PEEK_TABS_MIN_H }
      : { w: DOCK_MENU_W, h: listHeight(dockPeekRows(n, view), n) }
  if (!withTabs || !peekTabsFit(app, thumbs, view)) return base
  return { w: base.w + PEEK_TABS_GAP + PEEK_TABS_W, h: Math.max(base.h, Math.min(PEEK_TABS_MIN_H, peekMaxH(view))) }
}

/** Caixa de uma miniatura da prévia: px de CSS da janela (viewport); o host converte para pixels físicos */
export interface DockThumbSlot {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** Prévia na aba Apps: ao lado da coluna dos fixados (vão de 12 px), na altura do ícone (8 px acima), sem passar da aba. Medidas em px relativos à raiz da aba */
export function appsPeekPlace(p: { tileTop: number; colRight: number; rootW: number; rootH: number; h: number }): { left: number; top: number } {
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max))
  return { left: clamp(p.colRight + 12, 0, Math.max(0, p.rootW - DOCK_MENU_W)), top: clamp(p.tileTop - 8, 0, Math.max(0, p.rootH - p.h)) }
}
