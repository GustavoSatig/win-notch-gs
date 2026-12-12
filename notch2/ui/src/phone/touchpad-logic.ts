// Lógica pura do touchpad e teclado do celular (testada em tools/testes/phone.test.mjs): gestos do dedo, aceleração, juntar movimentos, erros da ponte
// (/api/input/*) e a lista de teclas. Nada aqui guarda o que se digita.
import { ERROR_TEXT } from './phone-logic'

export type PadEvent =
  | { k: 'm'; x: number; y: number }
  | { k: 'c'; b: 'l' | 'r' | 'm' }
  | { k: 'd' | 'u'; b: 'l' }
  | { k: 'w' | 'h'; v: number }
  | { k: 't'; s: string }
  | { k: 'key'; n: PadKey }

/** Teclas da lista fixa do injetor (a mesma de phone/input.js) */
export const PAD_KEYS = ['esc', 'tab', 'enter', 'backspace', 'delete', 'up', 'down', 'left', 'right', 'home', 'end', 'pageup', 'pagedown', 'space', 'f5', 'f11', 'alt+tab', 'alt+f4'] as const
export type PadKey = (typeof PAD_KEYS)[number]

/** Fileira de teclas do touchpad: rótulo curto e nome para leitor de tela */
export const PAD_KEY_LABELS: Record<PadKey, { label: string; aria: string }> = {
  esc: { label: 'Esc', aria: 'Esc' },
  tab: { label: 'Tab', aria: 'Tab' },
  enter: { label: '↵', aria: 'Enter' },
  backspace: { label: '⌫', aria: 'Apagar' },
  delete: { label: 'Del', aria: 'Delete' },
  up: { label: '↑', aria: 'Seta para cima' },
  down: { label: '↓', aria: 'Seta para baixo' },
  left: { label: '←', aria: 'Seta para a esquerda' },
  right: { label: '→', aria: 'Seta para a direita' },
  home: { label: 'Home', aria: 'Home' },
  end: { label: 'End', aria: 'End' },
  pageup: { label: 'PgUp', aria: 'Página para cima' },
  pagedown: { label: 'PgDn', aria: 'Página para baixo' },
  space: { label: 'Espaço', aria: 'Espaço' },
  f5: { label: 'F5', aria: 'F5, atualizar' },
  f11: { label: 'F11', aria: 'F11, tela cheia' },
  'alt+tab': { label: 'Alt+Tab', aria: 'Alt mais Tab, trocar de janela' },
  'alt+f4': { label: 'Alt+F4', aria: 'Alt mais F4, fechar a janela' },
}

export const MOVE_MAX = 400
export const WHEEL_MAX = 1200
export const BATCH_MAX = 64
/** O celular manda um lote a cada tanto (os movimentos se somam enquanto espera) */
export const SEND_MS = 40

// ---------- gestos ----------

/** Toque curto e parado = clique; mais que isto vira movimento */
export const TAP_MS = 260
export const TAP_SLOP_PX = 8
/** Dedo parado por tanto tempo (sem mexer) = aperta o botão e o próximo movimento arrasta */
export const HOLD_MS = 400
/** Cada pixel de rolagem com dois dedos vale tantas unidades de roda (120 = um dente) */
export const WHEEL_PER_PX = 5
/** Menos que isto de roda acumulada não é mandado ainda (evita pedidos mínimos) */
export const WHEEL_MIN = 12

export interface Gesture {
  pointers: Map<number, { x: number; y: number }>
  startT: number
  lastT: number
  maxFingers: number
  travel: number
  moved: boolean
  dragging: boolean
  accWheelY: number
  accWheelX: number
}

export const newGesture = (): Gesture => ({ pointers: new Map(), startT: 0, lastT: 0, maxFingers: 0, travel: 0, moved: false, dragging: false, accWheelY: 0, accWheelX: 0 })

/** Ganho do ponteiro: devagar = fino (1,1×), rápido = até 4× */
export function gain(speedPxPerMs: number): number {
  if (!Number.isFinite(speedPxPerMs) || speedPxPerMs <= 0) return 1.1
  return Math.max(1.1, Math.min(4, 1.1 + speedPxPerMs * 1.6))
}

/** Deslocamento do dedo (px) -> deslocamento do ponteiro no PC (inteiros); `dtMs` entre as duas amostras */
export function pointerDelta(dx: number, dy: number, dtMs: number): { x: number; y: number } {
  const dt = Math.max(8, dtMs)
  const g = gain(Math.hypot(dx, dy) / dt)
  return { x: Math.round(dx * g), y: Math.round(dy * g) }
}

const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v))

export function gestureDown(g: Gesture, id: number, x: number, y: number, t: number): void {
  if (g.pointers.size === 0) {
    g.startT = t
    g.travel = 0
    g.moved = false
    g.dragging = false
    g.maxFingers = 0
    g.accWheelX = 0
    g.accWheelY = 0
  }
  g.pointers.set(id, { x, y })
  g.maxFingers = Math.max(g.maxFingers, g.pointers.size)
  g.lastT = t
}

/** Dedo mexeu: devolve os eventos que isso gera (movimento com um dedo, roda com dois) */
export function gestureMove(g: Gesture, id: number, x: number, y: number, t: number): PadEvent[] {
  const p = g.pointers.get(id)
  if (!p) return []
  const dx = x - p.x
  const dy = y - p.y
  const dt = t - g.lastT
  p.x = x
  p.y = y
  g.lastT = t
  const n = g.pointers.size
  const out: PadEvent[] = []
  if (n === 1) {
    g.travel += Math.hypot(dx, dy)
    if (!g.moved && !g.dragging && g.travel <= TAP_SLOP_PX) return out
    g.moved = true
    const d = pointerDelta(dx, dy, dt)
    if (d.x !== 0 || d.y !== 0) out.push({ k: 'm', x: clamp(d.x, MOVE_MAX), y: clamp(d.y, MOVE_MAX) })
    return out
  }
  if (n >= 2) {
    // o centro dos dedos anda metade de cada deslocamento (o outro dedo ainda não mexeu nesta amostra)
    const cx = dx / n
    const cy = dy / n
    g.travel += Math.hypot(cx, cy)
    if (g.travel > TAP_SLOP_PX) g.moved = true
    if (!g.moved) return out
    g.accWheelY += cy * WHEEL_PER_PX
    g.accWheelX += cx * WHEEL_PER_PX
    if (Math.abs(g.accWheelY) >= WHEEL_MIN) {
      const v = clamp(Math.round(g.accWheelY), WHEEL_MAX)
      g.accWheelY -= v
      if (v !== 0) out.push({ k: 'w', v })
    }
    if (Math.abs(g.accWheelX) >= WHEEL_MIN) {
      const v = clamp(Math.round(g.accWheelX), WHEEL_MAX)
      g.accWheelX -= v
      if (v !== 0) out.push({ k: 'h', v: -v })
    }
  }
  return out
}

/** Chamado por um relógio: um dedo parado há HOLD_MS aperta o botão (arrastar) */
export function gestureHold(g: Gesture, t: number): PadEvent[] {
  if (g.pointers.size !== 1 || g.moved || g.dragging || g.maxFingers !== 1) return []
  if (t - g.startT < HOLD_MS) return []
  g.dragging = true
  return [{ k: 'd', b: 'l' }]
}

/** Dedo levantado: fim do arrasto ou clique (toque curto parado: 1 dedo = esquerdo, 2 = direito, 3 = do meio) */
export function gestureUp(g: Gesture, id: number, t: number): PadEvent[] {
  if (!g.pointers.delete(id)) return []
  if (g.pointers.size > 0) return []
  const out: PadEvent[] = []
  if (g.dragging) {
    g.dragging = false
    out.push({ k: 'u', b: 'l' })
  } else if (!g.moved && t - g.startT <= TAP_MS) {
    out.push({ k: 'c', b: g.maxFingers >= 3 ? 'm' : g.maxFingers === 2 ? 'r' : 'l' })
  }
  g.maxFingers = 0
  return out
}

/** Gesto cancelado (o sistema tomou o toque): solta o botão se estava arrastando, sem clique */
export function gestureCancel(g: Gesture): PadEvent[] {
  const out: PadEvent[] = g.dragging ? [{ k: 'u', b: 'l' }] : []
  g.pointers.clear()
  g.dragging = false
  g.moved = false
  g.maxFingers = 0
  return out
}

// ---------- fila de envio ----------

/** Põe um evento na fila juntando movimentos e rodas seguidos (a soma nunca passa do limite do injetor) */
export function pushEvent(queue: PadEvent[], ev: PadEvent): PadEvent[] {
  const last = queue[queue.length - 1]
  if (last && ev.k === 'm' && last.k === 'm') {
    const x = last.x + ev.x
    const y = last.y + ev.y
    if (Math.abs(x) <= MOVE_MAX && Math.abs(y) <= MOVE_MAX) return [...queue.slice(0, -1), { k: 'm', x, y }]
  }
  if (last && (ev.k === 'w' || ev.k === 'h') && last.k === ev.k) {
    const v = last.v + ev.v
    if (Math.abs(v) <= WHEEL_MAX && v !== 0) return [...queue.slice(0, -1), { k: ev.k, v }]
  }
  return [...queue, ev]
}

/** Tira da fila até BATCH_MAX eventos para um pedido */
export function takeBatch(queue: PadEvent[]): { batch: PadEvent[]; rest: PadEvent[] } {
  return { batch: queue.slice(0, BATCH_MAX), rest: queue.slice(BATCH_MAX) }
}

/** Texto digitado -> eventos 't' de até 200 unidades (sem partir um emoji); controle some, menos Enter e Tab */
export function textEvents(text: string): PadEvent[] {
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  const out: PadEvent[] = []
  let cur = ''
  for (const ch of clean) {
    if (cur.length + ch.length > 200) {
      out.push({ k: 't', s: cur })
      cur = ''
    }
    cur += ch
  }
  if (cur) out.push({ k: 't', s: cur })
  return out
}

/** Apagar n caracteres = n teclas Apagar */
export function backspaceEvents(n: number): PadEvent[] {
  return Array.from({ length: Math.max(0, Math.min(40, Math.floor(n))) }, () => ({ k: 'key', n: 'backspace' }) as PadEvent)
}

// ---------- erros ----------

export type TouchError =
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
  | 'physical'
  | 'rate'
  | 'locked'
  | 'capture'
  | 'timeout'
  | 'invalid'
  | 'failed'
  | 'server'

/** Resposta de erro de /api/input/* -> motivo. 409: fechado, desligada, jogo, toque-desligado, ocupada, parada, fisico, bloqueada, falhou · 429: ritmo ou limite · 502: captura ou host */
export function touchErrorKind(status: number, error: unknown): TouchError {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 409) {
    if (error === 'fechado') return 'closed'
    if (error === 'desligada') return 'apioff'
    if (error === 'jogo') return 'game'
    if (error === 'toque-desligado') return 'off'
    if (error === 'ocupada') return 'busy'
    if (error === 'parada') return 'stopped'
    if (error === 'fisico') return 'physical'
    if (error === 'bloqueada') return 'locked'
    return 'failed'
  }
  if (status === 429) return error === 'ritmo' ? 'rate' : 'limit'
  if (status === 502) return error === 'captura' ? 'capture' : 'server'
  if (status === 504) return 'timeout'
  if (status === 400 || status === 413) return 'invalid'
  return 'server'
}

export const TOUCH_ERROR_TEXT: Record<TouchError, string> = {
  network: ERROR_TEXT.network,
  revoked: ERROR_TEXT.revoked,
  owner: ERROR_TEXT.owner,
  closed: 'O notch está fechado no PC. Abra o notch para usar o touchpad.',
  apioff: 'A API local está desligada. No PC: Ajustes › Sobre › API local (scripts e atalhos).',
  off: 'No PC, "Usar o celular como touchpad e teclado" está desligado (Ajustes › Celular).',
  game: 'O touchpad não funciona no Modo Jogo nem com anti-cheat aberto.',
  busy: 'Outro aparelho está usando o touchpad agora.',
  limit: 'Muitas sessões seguidas. Espere alguns minutos.',
  stopped: 'Encerrado no PC.',
  physical: 'Você mexeu no mouse ou no teclado do PC: o touchpad parou.',
  rate: 'Devagar: o PC aceita no máximo 250 comandos por segundo.',
  locked: 'PC bloqueado.',
  capture: 'O PC não conseguiu executar o comando. Tente de novo.',
  timeout: 'O notch não respondeu a tempo. Veja se o PC está travado.',
  invalid: 'O notch recusou o comando.',
  failed: 'O notch não conseguiu abrir o touchpad agora. Tente de novo.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Motivos depois dos quais a sessão acabou (precisa de uma nova, com aviso novo no PC) */
export const ENDING_TOUCH_ERRORS: readonly TouchError[] = ['revoked', 'owner', 'closed', 'apioff', 'off', 'game', 'busy', 'limit', 'stopped', 'physical', 'timeout']

/** Sem comando por este tempo a ponte encerra (60 s) */
export const IDLE_END_MS = 60_000
