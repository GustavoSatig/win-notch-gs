// Lógica pura de "Ver e controlar a tela do PC" na PWA (testada em tools/testes/phone.test.mjs): corpo das respostas da ponte (/api/screen/*), motivos de erro,
// o que fazer a cada resposta de quadro, zoom (pinça), arrasto, conversão do toque em ponto da tela do PC, classificação dos gestos, rolagem, teclas e o texto
// digitado (diferença entre o que estava e o que ficou no campo). O celular só recebe um JPEG por consulta; nada é guardado nem vai a outro lugar.
import { ERROR_TEXT } from './phone-logic'

/** Informação do PC (GET /api/pc › pc.screen): os ajustes "Deixar o celular ver a tela" e "... controlar a tela" e quantas telas o PC tem */
export interface ScreenInfo {
  enabled: boolean
  count: number
  /** o PC deixa o celular controlar (mouse e teclado); só vale com `enabled` */
  control: boolean
}

/** Sessão aberta pela ponte: prazo (ms desde 1970), quantas telas, qual está sendo vista (0 = principal) e se o celular está controlando */
export interface ScreenSession {
  until: number
  screens: number
  screen: number
  control: boolean
}

/** Confere o screen do /api/pc (a ponte pode ser de outra versão): só booleano `true` liga e a contagem fica de 1 a 4 */
export function parseScreenInfo(raw: unknown): ScreenInfo {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const count = typeof r.count === 'number' && Number.isInteger(r.count) && r.count >= 1 && r.count <= 4 ? r.count : 1
  return { enabled: r.enabled === true, count, control: r.enabled === true && r.control === true }
}

/** Confere a resposta de start, switch e control ({ until, screens, screen, control }); fora do formato = null. Sem `control` (ponte antiga) = só vendo */
export function parseScreenSession(raw: unknown): ScreenSession | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const until = typeof r.until === 'number' && Number.isFinite(r.until) && r.until > 0 ? r.until : null
  const screens = typeof r.screens === 'number' && Number.isInteger(r.screens) && r.screens >= 1 && r.screens <= 4 ? r.screens : null
  const screen = typeof r.screen === 'number' && Number.isInteger(r.screen) && r.screen >= 0 ? r.screen : null
  if (until === null || screens === null || screen === null || screen >= screens) return null
  return { until, screens, screen, control: r.control === true }
}

export type ScreenError =
  | 'network'
  | 'revoked'
  | 'owner'
  | 'closed'
  | 'apioff'
  | 'off'
  | 'game'
  | 'busy'
  | 'limit'
  | 'stopped'
  | 'nocontrol'
  | 'paused'
  | 'rate'
  | 'locked'
  | 'capture'
  | 'timeout'
  | 'invalid'
  | 'failed'
  | 'server'

/**
 * Resposta de erro de /api/screen/* -> motivo. 409: fechado, desligada, jogo, tela-desligada, ocupada, parada, bloqueada, falhou ·
 * 429: limite (6 sessões em 10 min) · 502: captura ou host · 504: velho ou sem-resposta · 400/413: pedido recusado
 */
export function screenErrorKind(status: number, error: unknown): ScreenError {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 409) {
    if (error === 'fechado') return 'closed'
    if (error === 'desligada') return 'apioff'
    if (error === 'jogo') return 'game'
    if (error === 'tela-desligada') return 'off'
    if (error === 'ocupada') return 'busy'
    if (error === 'parada') return 'stopped'
    if (error === 'bloqueada') return 'locked'
    if (error === 'controle-desligado') return 'nocontrol'
    if (error === 'pausado') return 'paused'
    return 'failed'
  }
  if (status === 429) return error === 'ritmo' ? 'rate' : 'limit'
  if (status === 502) return error === 'captura' ? 'capture' : 'server'
  if (status === 504) return 'timeout'
  if (status === 400 || status === 413) return 'invalid'
  return 'server'
}

export const SCREEN_ERROR_TEXT: Record<ScreenError, string> = {
  network: ERROR_TEXT.network,
  revoked: ERROR_TEXT.revoked,
  owner: ERROR_TEXT.owner,
  closed: 'O notch está fechado no PC. Abra o notch para ver a tela.',
  apioff: 'A API local está desligada. No PC: Ajustes › Sobre › API local (scripts e atalhos).',
  off: 'No PC, "Deixar o celular ver a tela" está desligado (Ajustes › Celular).',
  game: 'A tela não pode ser vista no Modo Jogo, em tela cheia nem com anti-cheat aberto.',
  busy: 'Outro aparelho está vendo a tela agora.',
  limit: 'Muitas sessões seguidas. Espere alguns minutos.',
  stopped: 'Encerrada no PC.',
  nocontrol: 'No PC, "Deixar o celular controlar a tela" está desligado (Ajustes › Celular), ou o controle foi cortado lá.',
  paused: 'Você mexeu no mouse ou no teclado do PC: o controle pausou por alguns segundos.',
  rate: 'Devagar: o PC aceita no máximo 30 comandos por segundo.',
  locked: 'PC bloqueado.',
  capture: 'O PC não conseguiu capturar a tela agora. Tente de novo.',
  timeout: 'O notch não respondeu a tempo. Veja se o PC está travado.',
  invalid: 'O notch recusou o pedido.',
  failed: 'O notch não conseguiu abrir a tela agora. Tente de novo.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Motivos que fecham a sessão para sempre (precisa de "Continuar vendo" = sessão nova com aviso novo no PC) */
export const ENDING_ERRORS: readonly ScreenError[] = ['stopped', 'revoked', 'owner', 'closed', 'apioff', 'off', 'game', 'busy']

/** Depois de mostrar um quadro, espera isto para pedir o próximo (a ponte não deixa menos de 300 ms; 2 quadros por segundo no máximo) */
export const FRAME_GAP_MS = 500
/** Sem mudança (204) ou PC bloqueado: espera um pouco mais */
export const SAME_GAP_MS = 500
export const LOCKED_GAP_MS = 1000
/** Rede ruim: tenta de novo depois disto e desiste na 4ª falha seguida */
export const RETRY_MS = 1500
export const MAX_FAILS = 4

export type FrameStep =
  | { kind: 'show'; delay: number }
  | { kind: 'same'; delay: number }
  | { kind: 'locked'; delay: number }
  | { kind: 'retry'; delay: number }
  | { kind: 'end'; error: ScreenError }

/**
 * O que fazer com a resposta de GET /api/screen/frame: 200 com JPEG mostra · 204 igual ao anterior · 409 bloqueada fica esperando ·
 * 429 ocupado (quadro anterior ainda andando) e 502 captura tentam de novo · rede ruim tenta de novo até MAX_FAILS · o resto encerra
 */
export function frameStep(status: number, error: unknown, contentType: string | null, fails: number): FrameStep {
  if (status === 200) return /^image\/jpeg\b/i.test(contentType ?? '') ? { kind: 'show', delay: FRAME_GAP_MS } : { kind: 'end', error: 'server' }
  if (status === 204) return { kind: 'same', delay: SAME_GAP_MS }
  const kind = screenErrorKind(status, error)
  if (kind === 'locked') return { kind: 'locked', delay: LOCKED_GAP_MS }
  if (status === 429 && error === 'ocupado') return { kind: 'retry', delay: 300 }
  if (kind === 'network' || kind === 'capture' || kind === 'timeout') return fails + 1 >= MAX_FAILS ? { kind: 'end', error: kind } : { kind: 'retry', delay: RETRY_MS }
  return { kind: 'end', error: kind }
}

// ---------- zoom, arrasto e conversão do toque ----------

/** Pinça de 1× a 4×; dois toques rápidos (sem o modo Controlar) alternam 1× e 2,5× */
export const MIN_ZOOM = 1
export const MAX_ZOOM = 4
export const DOUBLE_TAP_ZOOM = 2.5

export interface Point {
  x: number
  y: number
}
export interface Size {
  w: number
  h: number
}
/** Enquadramento da imagem: zoom e deslocamento (px, a partir do centro da caixa); a imagem é desenhada em translate(x, y) scale(zoom) em volta do centro */
export interface View {
  zoom: number
  x: number
  y: number
}
export const FIT: View = { zoom: 1, x: 0, y: 0 }

export const clampZoom = (zoom: number): number => (Number.isFinite(zoom) ? Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom)) : MIN_ZOOM)

/** Quanto a imagem pode sair do centro (px) com este zoom: `box` = tamanho da caixa e `content` = tamanho da imagem sem zoom nesse eixo (padrão: a caixa inteira). Nunca mostra o fundo além da borda */
export function panLimit(zoom: number, box: number, content: number = box): number {
  return Math.max(0, (zoom * content - box) / 2)
}

/** Posição do arrasto presa aos limites (px) */
export function clampPan(offset: number, zoom: number, box: number, content: number = box): number {
  const limit = panLimit(zoom, box, content)
  return Math.max(-limit, Math.min(limit, Number.isFinite(offset) ? offset : 0))
}

/** Zoom e deslocamento presos aos limites. `shown` = tamanho da imagem sem zoom dentro da caixa (o letterbox fica de fora) */
export function clampView(view: View, box: Size, shown: Size): View {
  const zoom = clampZoom(view.zoom)
  return { zoom, x: clampPan(view.x, zoom, box.w, shown.w), y: clampPan(view.y, zoom, box.h, shown.h) }
}

/**
 * Pinça: o ponto da imagem que estava sob `from` (coordenadas da caixa) passa a ficar sob `to` (os dedos andaram) e o zoom vira `zoom`.
 * Com from = to é "dar zoom em volta do ponto".
 */
export function pinchView(view: View, box: Size, shown: Size, from: Point, to: Point, zoom: number): View {
  const z = clampZoom(zoom)
  const cx = box.w / 2
  const cy = box.h / 2
  // o ponto da imagem (coordenadas da caixa, sem zoom nem deslocamento) que está sob `from`
  const ox = cx + (from.x - view.x - cx) / view.zoom
  const oy = cy + (from.y - view.y - cy) / view.zoom
  return clampView({ zoom: z, x: to.x - cx - z * (ox - cx), y: to.y - cy - z * (oy - cy) }, box, shown)
}

/** Dois toques rápidos: com zoom volta a 1×; sem zoom vai a 2,5× em volta do toque */
export function doubleTapView(view: View, box: Size, shown: Size, at: Point): View {
  return view.zoom > 1.05 ? FIT : pinchView(FIT, box, shown, at, at, DOUBLE_TAP_ZOOM)
}

/**
 * Toque na caixa -> ponto do quadro (0 a 1 em cada eixo; é a fração da tela do PC escolhida). Considera o zoom, o deslocamento, o tamanho da caixa e o da
 * imagem (`shown`, centrada: o que sobra nas bordas é letterbox). Fora da imagem = null (não clica no preto).
 */
export function pointToFrame(point: Point, view: View, box: Size, shown: Size): Point | null {
  if (!(shown.w > 0 && shown.h > 0 && box.w > 0 && box.h > 0 && view.zoom > 0)) return null
  const cx = box.w / 2
  const cy = box.h / 2
  const ox = cx + (point.x - view.x - cx) / view.zoom
  const oy = cy + (point.y - view.y - cy) / view.zoom
  const u = (ox - (box.w - shown.w) / 2) / shown.w
  const v = (oy - (box.h - shown.h) / 2) / shown.h
  if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null
  return { x: u, y: v }
}

// ---------- zoom nítido: o pedaço da tela que o PC manda em alta resolução ----------

/** Pedaço da tela do PC em frações de 0 a 1 do quadro (x, y = canto de cima à esquerda) */
export interface Region {
  x: number
  y: number
  w: number
  h: number
}
/** Abaixo deste zoom o quadro inteiro basta; daqui para cima a PWA pede só o que está à vista */
export const SHARP_ZOOM = 1.5
/** O pedaço pedido é a vista mais isto de cada lado (fração do tamanho da vista), para o arrasto curto não mostrar borrado */
export const SHARP_MARGIN = 0.1
/** Espera o zoom ou o arrasto parar por este tempo antes de pedir o pedaço novo */
export const SHARP_DEBOUNCE_MS = 250
/** Menor pedaço que a ponte aceita (5% em cada lado) */
export const SHARP_MIN = 0.05
const floor4 = (v: number): number => Math.floor(v * 10000 + 1e-9) / 10000

/**
 * O que está à vista com este enquadramento, mais a margem, em frações do quadro; null abaixo de SHARP_ZOOM (ou sem nada do quadro à vista).
 * `box` = caixa que recebe os dedos e `shown` = tamanho do quadro sem zoom dentro dela (o que sobra é letterbox), como no pointToFrame.
 */
export function visibleRegion(view: View, box: Size, shown: Size, margin: number = SHARP_MARGIN): Region | null {
  if (!(shown.w > 0 && shown.h > 0 && box.w > 0 && box.h > 0) || !(view.zoom >= SHARP_ZOOM)) return null
  const cx = box.w / 2
  const cy = box.h / 2
  const toU = (px: number) => (cx + (px - view.x - cx) / view.zoom - (box.w - shown.w) / 2) / shown.w
  const toV = (py: number) => (cy + (py - view.y - cy) / view.zoom - (box.h - shown.h) / 2) / shown.h
  let u0 = Math.max(0, toU(0))
  let u1 = Math.min(1, toU(box.w))
  let v0 = Math.max(0, toV(0))
  let v1 = Math.min(1, toV(box.h))
  if (!(u1 > u0 && v1 > v0)) return null
  const mu = (u1 - u0) * margin
  const mv = (v1 - v0) * margin
  u0 = Math.max(0, u0 - mu)
  u1 = Math.min(1, u1 + mu)
  v0 = Math.max(0, v0 - mv)
  v1 = Math.min(1, v1 + mv)
  let w = Math.max(SHARP_MIN, u1 - u0)
  let h = Math.max(SHARP_MIN, v1 - v0)
  const x = Math.min(Math.max(0, u0), 1 - w)
  const y = Math.min(Math.max(0, v0), 1 - h)
  w = Math.min(w, 1 - x)
  h = Math.min(h, 1 - y)
  // tudo arredondado para baixo: x + w e y + h nunca passam de 1 por causa da casa decimal
  return { x: floor4(x), y: floor4(y), w: floor4(w), h: floor4(h) }
}

/**
 * Precisa pedir outro pedaço? Sim se ainda não há um pedido (ou não se sabe o que a ponte tem: `undefined`), se a vista saiu do que já foi pedido
 * ou se o pedido está bem maior que o necessário (deu mais zoom: o pedaço menor sai mais nítido).
 */
export function needsNewRegion(current: Region | null | undefined, desired: Region): boolean {
  if (!current) return true
  const eps = 0.0005
  const inside = desired.x >= current.x - eps && desired.y >= current.y - eps && desired.x + desired.w <= current.x + current.w + eps && desired.y + desired.h <= current.y + current.h + eps
  if (!inside) return true
  return current.w * current.h > desired.w * desired.h * 2.2
}

/** Onde o pedaço em alta resolução fica, em px dentro da caixa sem zoom (o zoom e o arrasto vêm da transformação em volta, a mesma do quadro de baixo) */
export function regionBox(rect: Region, box: Size, shown: Size): { left: number; top: number; width: number; height: number } {
  return { left: (box.w - shown.w) / 2 + rect.x * shown.w, top: (box.h - shown.h) / 2 + rect.y * shown.h, width: rect.w * shown.w, height: rect.h * shown.h }
}

/** O corpo de POST /api/screen/view */
export type ViewBody = { full: true } | Region

// ---------- gestos ----------

/** O dedo andou menos que isto (px) e soltou antes de LONG_PRESS_MS: é um toque */
export const TAP_SLOP_PX = 10
/** Segurar este tempo (ms) sem mexer = clique direito (só no modo Controlar) */
export const LONG_PRESS_MS = 500
/** Dois toques com no máximo este intervalo (ms) e esta distância (px) alternam o zoom */
export const DOUBLE_TAP_MS = 300
export const DOUBLE_TAP_PX = 40
/** Dois dedos: a distância entre eles mudou isto (px) = pinça; o centro andou isto (px) com a distância igual = rolagem */
export const PINCH_PX = 20
export const SCROLL_PX = 14
/** Unidades de roda (120 = um dente) por pixel de dedo, na rolagem de dois dedos */
export const WHEEL_PER_PX = 4
/** No máximo um comando de rolagem a cada tanto (ms) */
export const SCROLL_EVERY_MS = 70

export type TwoFingers = 'undecided' | 'pinch' | 'scroll'

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * O que dois dedos estão fazendo, comparando o começo com agora: a distância entre eles mudou = pinça; o centro andou com a distância quase igual = rolagem
 * (no modo Controlar) ou pinça com arrasto (sem o modo, é como se move a imagem com dois dedos); antes disso, indeciso.
 */
export function classifyTwoFingers(start: { dist: number; center: Point }, now: { dist: number; center: Point }, control: boolean): TwoFingers {
  if (Math.abs(now.dist - start.dist) >= PINCH_PX) return 'pinch'
  if (distance(now.center, start.center) >= SCROLL_PX) return control ? 'scroll' : 'pinch'
  return 'undecided'
}

/** Dois toques seguidos? (`prev` = o toque anterior) */
export function isDoubleTap(prev: { t: number; x: number; y: number } | null, now: { t: number; x: number; y: number }): boolean {
  return prev !== null && now.t - prev.t <= DOUBLE_TAP_MS && now.t >= prev.t && distance(prev, now) <= DOUBLE_TAP_PX
}

/** Rolagem de dois dedos: `dy` px de dedo -> unidades de roda (negativo = para baixo; o conteúdo acompanha o dedo, como no celular) */
export function wheelFromDrag(dy: number, zoom: number): number {
  const wheel = Math.round((dy * WHEEL_PER_PX) / Math.max(1, zoom))
  return Math.max(-1200, Math.min(1200, wheel))
}

// ---------- controle: o que vai à ponte ----------

/**
 * Teclas e combinações que a ponte e o capturador aceitam (a MESMA lista de phone/screen.js `KEYS` e de phone/tela.cs; um teste compara as três, na mesma ordem).
 * As simples podem repetir (`repeat`); as combinações (com `+`) saem num SendInput só, com o modificador sempre solto no fim, e não repetem. Sem Win+qualquer coisa nem Ctrl+Alt+Del.
 */
export const SPECIAL_KEYS = [
  'enter', 'backspace', 'tab', 'esc', 'up', 'down', 'left', 'right', 'win', 'delete', 'home', 'end', 'pageup', 'pagedown', 'space', 'f5', 'f11',
  'shift+tab', 'alt+tab', 'alt+f4', 'ctrl+a', 'ctrl+c', 'ctrl+v', 'ctrl+x', 'ctrl+z', 'ctrl+y', 'ctrl+f', 'ctrl+s', 'ctrl+w', 'ctrl+t', 'ctrl+l',
] as const
export type SpecialKey = (typeof SPECIAL_KEYS)[number]
export const KEY_LABELS: Record<SpecialKey, { label: string; aria: string }> = {
  enter: { label: 'Enter', aria: 'Enter' },
  backspace: { label: 'Apagar', aria: 'Apagar (Backspace)' },
  tab: { label: 'Tab', aria: 'Tab' },
  esc: { label: 'Esc', aria: 'Esc' },
  left: { label: '←', aria: 'Seta para a esquerda' },
  up: { label: '↑', aria: 'Seta para cima' },
  down: { label: '↓', aria: 'Seta para baixo' },
  right: { label: '→', aria: 'Seta para a direita' },
  win: { label: 'Win', aria: 'Tecla Windows' },
  delete: { label: 'Del', aria: 'Delete' },
  home: { label: 'Home', aria: 'Home' },
  end: { label: 'End', aria: 'End' },
  pageup: { label: 'PgUp', aria: 'Página para cima' },
  pagedown: { label: 'PgDn', aria: 'Página para baixo' },
  space: { label: 'Espaço', aria: 'Espaço' },
  f5: { label: 'F5', aria: 'F5, atualizar' },
  f11: { label: 'F11', aria: 'F11, tela cheia' },
  'shift+tab': { label: 'Shift+Tab', aria: 'Shift mais Tab, campo anterior' },
  'alt+tab': { label: 'Alt+Tab', aria: 'Alt mais Tab, trocar de janela' },
  'alt+f4': { label: 'Alt+F4', aria: 'Alt mais F4, fechar a janela' },
  'ctrl+a': { label: 'Ctrl+A', aria: 'Control mais A, selecionar tudo' },
  'ctrl+c': { label: 'Ctrl+C', aria: 'Control mais C, copiar' },
  'ctrl+v': { label: 'Ctrl+V', aria: 'Control mais V, colar' },
  'ctrl+x': { label: 'Ctrl+X', aria: 'Control mais X, recortar' },
  'ctrl+z': { label: 'Ctrl+Z', aria: 'Control mais Z, desfazer' },
  'ctrl+y': { label: 'Ctrl+Y', aria: 'Control mais Y, refazer' },
  'ctrl+f': { label: 'Ctrl+F', aria: 'Control mais F, procurar' },
  'ctrl+s': { label: 'Ctrl+S', aria: 'Control mais S, salvar' },
  'ctrl+w': { label: 'Ctrl+W', aria: 'Control mais W, fechar a aba' },
  'ctrl+t': { label: 'Ctrl+T', aria: 'Control mais T, nova aba' },
  'ctrl+l': { label: 'Ctrl+L', aria: 'Control mais L, barra de endereço' },
}

/** Fileira de teclas sempre à mão (duas linhas); o resto fica atrás de "Mais teclas" */
export const KEY_ROWS: readonly (readonly SpecialKey[])[] = [
  ['esc', 'tab', 'left', 'up', 'down', 'right', 'delete'],
  ['ctrl+c', 'ctrl+v', 'ctrl+z', 'ctrl+a', 'alt+tab'],
]
export const MORE_KEYS: readonly SpecialKey[] = ['enter', 'backspace', 'space', 'home', 'end', 'pageup', 'pagedown', 'f5', 'f11', 'shift+tab', 'ctrl+x', 'ctrl+y', 'ctrl+f', 'ctrl+s', 'ctrl+t', 'ctrl+l', 'ctrl+w', 'alt+f4', 'win']
/** Teclas que fecham coisas: o primeiro toque pede confirmação (o segundo, em até CLOSE_CONFIRM_MS, manda) */
export const CLOSING_KEYS: readonly SpecialKey[] = ['alt+f4', 'ctrl+w']
export const CLOSE_CONFIRM_MS = 3000

/** Corpo de POST /api/screen/input; x e y = fração do quadro (0 a 1), juntos ou nenhum */
export type InputBody =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'click'; x?: number; y?: number; button?: 'left' | 'right' }
  | { kind: 'scroll'; dy: number; x?: number; y?: number }
  | { kind: 'text'; text: string }
  | { kind: 'key'; key: SpecialKey; repeat?: number }
/** Vários comandos num pedido só (1 a BATCH_MAX); a ponte faz em ordem e para no primeiro que falhar */
export type BatchBody = { events: InputBody[] }

// ---------- lote: os comandos do dedo juntados a cada 40 ms ----------

/** Quanto a ponte aceita por pedido: no máximo 32 comandos e peso 30 (o limite de 30 eventos por segundo) */
export const BATCH_MAX = 32
export const BATCH_WEIGHT_MAX = 30
/** Os comandos soltos esperam até tanto (ms) para sair juntos; o primeiro de uma pausa sai na hora */
export const BATCH_MS = 40
/** Um comando solto que esperou mais que isto (ms) é descartado: um clique atrasado cairia no lugar errado */
export const STALE_MS = 1500

/** Quantos eventos o comando conta nos 30 por segundo (a ponte usa a mesma conta): ponto + clique/rolagem = 2, tecla repetida = repeat */
export function inputWeight(body: InputBody): number {
  if (body.kind === 'key') return body.repeat ?? 1
  if ((body.kind === 'click' || body.kind === 'scroll') && body.x !== undefined) return 2
  return 1
}

export interface Queued {
  body: InputBody
  /** quando entrou na fila (ms) */
  at: number
}

/** Põe o comando na fila: entre dois cliques (ou rolagens) vale só o último movimento; um movimento novo troca o que estava no fim da fila */
export function pushLoose(queue: Queued[], body: InputBody, at: number): Queued[] {
  const last = queue[queue.length - 1]
  if (body.kind === 'move' && last && last.body.kind === 'move') return [...queue.slice(0, -1), { body, at }]
  return [...queue, { body, at }]
}

/** O próximo lote da fila: tira o que esperou demais e leva comandos até BATCH_MAX e peso BATCH_WEIGHT_MAX (o resto fica) */
export function takeBatch(queue: Queued[], now: number): { items: Queued[]; rest: Queued[] } {
  const fresh = queue.filter((q) => now - q.at <= STALE_MS)
  const items: Queued[] = []
  let weight = 0
  for (const q of fresh) {
    const w = inputWeight(q.body)
    if (items.length >= BATCH_MAX || weight + w > BATCH_WEIGHT_MAX) break
    items.push(q)
    weight += w
  }
  return { items, rest: fresh.slice(items.length) }
}

/** Corpo do pedido: um comando sozinho vai como sempre (ponte antiga entende); dois ou mais vão em `events` */
export function batchBody(bodies: InputBody[]): InputBody | BatchBody {
  return bodies.length === 1 ? bodies[0] : { events: bodies }
}

// ---------- touchpad dentro da tela ----------

export type ScreenMode = 'direct' | 'pad'

/** Um dedo anda `dx`, `dy` (px na caixa) e o ponteiro anda o mesmo sobre o que se vê: dividido pelo zoom. `pos` e o resultado são frações do quadro (0 a 1), presas às bordas */
export function padMove(pos: Point, dx: number, dy: number, shown: Size, zoom: number): Point {
  if (!(shown.w > 0 && shown.h > 0) || !(zoom > 0)) return pos
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  return { x: clamp(pos.x + dx / (shown.w * zoom)), y: clamp(pos.y + dy / (shown.h * zoom)) }
}

/** O contrário de pointToFrame: onde o ponto do quadro (0 a 1) aparece na caixa (px), com o zoom e o deslocamento */
export function frameToPoint(frame: Point, view: View, box: Size, shown: Size): Point {
  const cx = box.w / 2
  const cy = box.h / 2
  const ox = (box.w - shown.w) / 2 + frame.x * shown.w
  const oy = (box.h - shown.h) / 2 + frame.y * shown.h
  return { x: cx + view.x + view.zoom * (ox - cx), y: cy + view.y + view.zoom * (oy - cy) }
}

/** Fica este tanto (px) de folga entre o ponteiro e a borda da caixa quando a imagem acompanha o ponteiro */
export const FOLLOW_MARGIN_PX = 28

/** Com zoom, o ponteiro não pode sair da caixa: a imagem se desloca só o que falta para ele voltar à vista (com folga) */
export function followPointer(view: View, box: Size, shown: Size, frame: Point): View {
  if (view.zoom <= 1.001) return view
  const at = frameToPoint(frame, view, box, shown)
  const margin = Math.min(FOLLOW_MARGIN_PX, box.w / 4, box.h / 4)
  let dx = 0
  let dy = 0
  if (at.x < margin) dx = margin - at.x
  else if (at.x > box.w - margin) dx = box.w - margin - at.x
  if (at.y < margin) dy = margin - at.y
  else if (at.y > box.h - margin) dy = box.h - margin - at.y
  if (dx === 0 && dy === 0) return view
  return clampView({ zoom: view.zoom, x: view.x + dx, y: view.y + dy }, box, shown)
}

/** Dois dedos que tocam e soltam rápido (sem andar nem abrir) = clique direito no modo Touchpad */
export const TWO_TAP_MS = 350

/** Limites que a ponte também confere */
export const TEXT_MAX = 500
export const REPEAT_MAX = 30

export type InputStep =
  | { kind: 'ok' }
  | { kind: 'slow' }
  | { kind: 'paused'; ms: number }
  | { kind: 'off' }
  | { kind: 'locked' }
  | { kind: 'drop' }
  | { kind: 'fail' }
  | { kind: 'end'; error: ScreenError }

/**
 * O que fazer com a resposta de POST /api/screen/input: 200 feito · 429 ritmo = tenta de novo daqui a pouco · 409 pausado = você mexeu no PC, perde este comando ·
 * 409 controle-desligado = o PC cortou o controle · 409 bloqueada = PC bloqueado · 400/413 = comando recusado, descarta · rede, 502 e 504 = falha passageira ·
 * o resto (parada, jogo, outro aparelho, token...) encerra a visão
 */
export function inputStep(status: number, error: unknown, ms?: unknown): InputStep {
  if (status === 200) return { kind: 'ok' }
  const kind = screenErrorKind(status, error)
  if (kind === 'rate') return { kind: 'slow' }
  if (kind === 'paused') return { kind: 'paused', ms: typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, Math.min(3000, ms)) : 3000 }
  if (kind === 'nocontrol') return { kind: 'off' }
  if (kind === 'locked') return { kind: 'locked' }
  if (kind === 'invalid') return { kind: 'drop' }
  if (kind === 'network' || kind === 'capture' || kind === 'timeout' || kind === 'server') return { kind: 'fail' }
  return { kind: 'end', error: kind }
}

/** Aviso curto para o que o PC respondeu a um comando (null = nada a avisar) */
export function inputNotice(step: InputStep): string | null {
  switch (step.kind) {
    case 'slow':
      return SCREEN_ERROR_TEXT.rate
    case 'paused':
      return SCREEN_ERROR_TEXT.paused
    case 'off':
      return SCREEN_ERROR_TEXT.nocontrol
    case 'locked':
      return SCREEN_ERROR_TEXT.locked
    case 'drop':
      return SCREEN_ERROR_TEXT.invalid
    case 'fail':
      return 'Sem sinal com o PC: o comando não foi.'
    default:
      return null
  }
}

/** Posição do aviso de zoom: "2,5×" (uma casa, vírgula) */
export function formatZoom(zoom: number): string {
  return `${(Math.round(clampZoom(zoom) * 10) / 10).toFixed(1).replace('.', ',')}×`
}

// ---------- texto digitado ----------

/** O campo de digitação começa com este enchimento de espaços: dá o que apagar mesmo sem nada digitado, e cada tecla Apagar do celular vira um Apagar no PC */
export const TYPE_PAD = ' '.repeat(24)

const isHigh = (c: number) => c >= 0xd800 && c <= 0xdbff

/** Entre o que o campo tinha e o que ficou: quantos caracteres foram apagados (do fim) e o texto novo. Não parte um emoji ao meio */
export function diffTyped(prev: string, next: string): { deleted: number; inserted: string } {
  let i = 0
  const max = Math.min(prev.length, next.length)
  while (i < max && prev.charCodeAt(i) === next.charCodeAt(i)) i++
  if (i > 0 && isHigh(prev.charCodeAt(i - 1))) i-- // parou no meio de um par substituto
  return { deleted: [...prev.slice(i)].length, inserted: next.slice(i) }
}

/** Passo da fila de digitação: apagar n vezes, digitar um texto ou apertar uma tecla da fileira (a ordem do que o dedo fez é mantida) */
export type TypedOp = { kind: 'backspace'; n: number } | { kind: 'text'; text: string } | { kind: 'key'; key: SpecialKey }

/** Junta o que mudou no campo à fila: o que está seguido e é do mesmo tipo vira um passo só (apagar vem antes de digitar) */
export function pushTyped(ops: TypedOp[], deleted: number, inserted: string): TypedOp[] {
  const out = ops.slice()
  if (deleted > 0) {
    const last = out[out.length - 1]
    if (last && last.kind === 'backspace') out[out.length - 1] = { kind: 'backspace', n: last.n + deleted }
    else out.push({ kind: 'backspace', n: deleted })
  }
  if (inserted) {
    const last = out[out.length - 1]
    if (last && last.kind === 'text') out[out.length - 1] = { kind: 'text', text: last.text + inserted }
    else out.push({ kind: 'text', text: inserted })
  }
  return out
}

/** Tecla da fileira entra na fila depois do que já foi digitado (Apagar vai por pushTyped, que junta com o apagar do teclado) */
export function pushKey(ops: TypedOp[], key: SpecialKey): TypedOp[] {
  return key === 'backspace' ? pushTyped(ops, 1, '') : [...ops, { kind: 'key', key }]
}

/** Um passo vira um ou mais pedidos à ponte (apagar até 30 por vez, texto até 500 caracteres por vez; um par substituto nunca é partido) */
export function typedBodies(op: TypedOp): InputBody[] {
  if (op.kind === 'key') return [{ kind: 'key', key: op.key }]
  if (op.kind === 'backspace') {
    const out: InputBody[] = []
    for (let left = Math.max(0, Math.floor(op.n)); left > 0; left -= REPEAT_MAX) out.push({ kind: 'key', key: 'backspace', repeat: Math.min(left, REPEAT_MAX) })
    return out
  }
  const chars = [...op.text]
  const out: InputBody[] = []
  for (let i = 0; i < chars.length; i += TEXT_MAX) out.push({ kind: 'text', text: chars.slice(i, i + TEXT_MAX).join('') })
  return out
}

/** O texto tem algo que a ponte recusaria (caractere de controle, separador de linha ou UTF-16 quebrado)? Tira o que não pode ir */
export function cleanTyped(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
}

/** Quando o celular oferece [Continuar]: nos últimos tantos segundos da sessão */
export const RENEW_OFFER_S = 30

/** Quanto dura a sessão (5, 15 ou 30 min), pelo que falta logo depois de abrir ou renovar: o mais perto dos três */
export function sessionMinutes(untilMs: number, nowMs: number): 5 | 15 | 30 {
  const min = (untilMs - nowMs) / 60000
  return min > 22.5 ? 30 : min > 10 ? 15 : 5
}

/** O [Continuar +N min] aparece? Só nos últimos 30 s e antes de acabar */
export function canOfferRenew(leftSeconds: number): boolean {
  return leftSeconds > 0 && leftSeconds <= RENEW_OFFER_S
}

/** Segundos que faltam (nunca negativo) */
export function screenLeftSeconds(until: number, now: number): number {
  return Math.max(0, Math.ceil((until - now) / 1000))
}

/** "4:31" */
export function formatLeft(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Rótulo do chip de tela: "Tela 1 (principal)", "Tela 2"... */
export function screenLabel(index: number): string {
  return index === 0 ? 'Tela 1 (principal)' : `Tela ${index + 1}`
}
