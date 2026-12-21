// Corrente de quadros da tela do PC na PWA (CONTRATOS §9, GET /api/screen/stream): leitor dos registros, o que fazer com cada um, a conta de quadros e bytes do
// rodapé, o plano B (quadro a quadro) e a preferência "Economia de dados". Tudo puro (testado em tools/testes/tela-fluxo.test.mjs); o pedido de rede fica em screen-api.ts.
// Cada registro é `etiqueta (4 ASCII) | tamanho (uint32 BE) | dados`: JPEG (um quadro), JPGR (um pedaço da tela em alta resolução: 8 bytes x, y, w, h em uint16 BE de 0 a 10000 e o JPEG),
// LOCK (PC bloqueado), PING (a corrente está viva) e STOP (acabou, com o motivo).
// O quadro só passa pela memória até virar uma URL local (blob:); nada é guardado.
import type { Region, ScreenError } from './screen-logic'

/** Nenhum registro da ponte passa disto (o capturador também recusa); acima o leitor desiste da corrente */
export const MAX_RECORD_BYTES = 8 * 1024 * 1024

export type StopReason = 'parada' | 'tempo' | 'jogo' | 'captura' | 'outra'

export type FrameRecord = { tag: 'JPEG'; data: Uint8Array } | { tag: 'JPGR'; rect: Region; data: Uint8Array } | { tag: 'LOCK' } | { tag: 'PING' } | { tag: 'STOP'; reason: StopReason | null }

/** A corrente trouxe algo fora do contrato (registro maior que o limite) */
export class FrameStreamError extends Error {}

const STOP_REASONS: readonly StopReason[] = ['parada', 'tempo', 'jogo', 'captura', 'outra']

function ascii(bytes: Uint8Array): string {
  let text = ''
  for (const b of bytes) text += String.fromCharCode(b)
  return text
}

/** Cabeçalho de 8 bytes de um JPGR (x, y, w, h em uint16 BE, 0 a 10000) -> o pedaço em frações e o JPEG que vem depois; fora do contrato = null */
export function parseRegionHeader(data: Uint8Array): { rect: Region; jpeg: Uint8Array } | null {
  if (data.length <= 8) return null
  const view = new DataView(data.buffer, data.byteOffset, 8)
  const [x, y, w, h] = [0, 2, 4, 6].map((at) => view.getUint16(at))
  if (w < 1 || h < 1 || x + w > 10000 || y + h > 10000) return null
  return { rect: { x: x / 10000, y: y / 10000, w: w / 10000, h: h / 10000 }, jpeg: data.subarray(8) }
}

/**
 * Leitor dos registros: recebe os pedaços como chegam (um registro pode vir em vários, e um pedaço pode ter vários registros).
 * Etiqueta desconhecida é descartada (a ponte pode ser mais nova). Registro acima de 8 MB lança FrameStreamError.
 */
export class FrameReader {
  private buf = new Uint8Array(64 * 1024)
  private start = 0
  private end = 0

  push(chunk: Uint8Array): FrameRecord[] {
    this.append(chunk)
    const out: FrameRecord[] = []
    for (;;) {
      if (this.end - this.start < 8) break
      const view = new DataView(this.buf.buffer, this.buf.byteOffset + this.start, 8)
      const size = view.getUint32(4)
      if (size > MAX_RECORD_BYTES) throw new FrameStreamError('registro grande demais')
      if (this.end - this.start < 8 + size) break
      const tag = ascii(this.buf.subarray(this.start, this.start + 4))
      const data = this.buf.slice(this.start + 8, this.start + 8 + size)
      this.start += 8 + size
      if (tag === 'JPEG') out.push({ tag, data })
      else if (tag === 'JPGR') {
        const region = parseRegionHeader(data)
        if (region) out.push({ tag, rect: region.rect, data: region.jpeg })
      }
      else if (tag === 'LOCK' || tag === 'PING') out.push({ tag })
      else if (tag === 'STOP') {
        const reason = ascii(data)
        out.push({ tag, reason: (STOP_REASONS as readonly string[]).includes(reason) ? (reason as StopReason) : null })
      }
    }
    if (this.start === this.end) {
      this.start = 0
      this.end = 0
    }
    return out
  }

  /** Quantos bytes ainda esperam o resto de um registro (só para teste) */
  get pending(): number {
    return this.end - this.start
  }

  private append(chunk: Uint8Array): void {
    const need = this.end - this.start + chunk.length
    if (this.end + chunk.length > this.buf.length) {
      // compacta; se ainda não couber, cresce (dobrando)
      let capacity = this.buf.length
      while (capacity < need) capacity *= 2
      const next = capacity === this.buf.length ? this.buf : new Uint8Array(capacity)
      next.set(this.buf.subarray(this.start, this.end), 0)
      this.buf = next
      this.end -= this.start
      this.start = 0
    }
    this.buf.set(chunk, this.end)
    this.end += chunk.length
  }
}

export type RecordStep =
  | { kind: 'frame'; data: Uint8Array }
  /** um pedaço da tela em alta resolução (zoom nítido), com a posição dele no quadro */
  | { kind: 'region'; rect: Region; data: Uint8Array }
  | { kind: 'locked' }
  | { kind: 'alive' }
  /** a sessão acabou por este motivo (`time` = os 5 minutos) */
  | { kind: 'end'; error: ScreenError | 'time' }
  /** a corrente acabou sem a sessão acabar (capturador com problema): conta como falha do fluxo */
  | { kind: 'fail' }

/** O que fazer com um registro da corrente */
export function recordStep(record: FrameRecord): RecordStep {
  switch (record.tag) {
    case 'JPEG':
      return { kind: 'frame', data: record.data }
    case 'JPGR':
      return { kind: 'region', rect: record.rect, data: record.data }
    case 'LOCK':
      return { kind: 'locked' }
    case 'PING':
      return { kind: 'alive' }
    case 'STOP':
      if (record.reason === 'tempo') return { kind: 'end', error: 'time' }
      if (record.reason === 'jogo') return { kind: 'end', error: 'game' }
      if (record.reason === 'outra') return { kind: 'end', error: 'busy' } // outra corrente do mesmo aparelho tomou o lugar desta
      if (record.reason === 'captura') return { kind: 'fail' }
      return { kind: 'end', error: 'stopped' }
  }
}

// ---------- plano B: do fluxo para o quadro a quadro ----------

/** Nada chegou (nem o PING do começo) em tanto tempo: o fluxo não passa (proxy que segura a resposta), vai para o quadro a quadro */
export const STREAM_FIRST_MS = 3000
/** Duas falhas da corrente em 10 s mandam para o quadro a quadro */
export const STREAM_FAIL_WINDOW_MS = 10_000
export const STREAM_FAILS_MAX = 2
/** Espera antes de reabrir a corrente depois de uma falha */
export const STREAM_RETRY_MS = 600

/** Registra uma falha da corrente: guarda só as dos últimos 10 s e diz se já é hora do plano B */
export function noteStreamFailure(history: readonly number[], now: number): { history: number[]; fallback: boolean } {
  const next = [...history.filter((at) => now - at < STREAM_FAIL_WINDOW_MS), now]
  return { history: next, fallback: next.length >= STREAM_FAILS_MAX }
}

/** O navegador deixa ler a resposta aos poucos? (sem isto vai direto para o quadro a quadro) */
export function canStreamBody(): boolean {
  return typeof ReadableStream !== 'undefined' && typeof Response !== 'undefined' && typeof Response.prototype === 'object' && 'body' in Response.prototype
}

// ---------- rodapé: quadros por segundo e dados da sessão ----------

const METER_WINDOW_MS = 5000

export interface Meter {
  /** um quadro de `bytes` chegou em `at` */
  add(bytes: number, at: number): void
  /** quadros por segundo nos últimos 5 s (ou desde o primeiro quadro, se ele for mais novo que isso) */
  rate(at: number): number
  /** bytes de quadro desde que a sessão abriu */
  readonly bytes: number
}

export function createMeter(): Meter {
  let stamps: number[] = []
  let total = 0
  return {
    add(bytes, at) {
      total += Math.max(0, bytes)
      stamps.push(at)
      if (stamps.length > 200) stamps = stamps.slice(-200)
    },
    rate(at) {
      const recent = stamps.filter((stamp) => at - stamp <= METER_WINDOW_MS)
      if (recent.length === 0) return 0
      const span = Math.max(1000, Math.min(METER_WINDOW_MS, at - recent[0]))
      return recent.length / (span / 1000)
    },
    get bytes() {
      return total
    },
  }
}

/** 3,2 MB / 480 KB (vírgula decimal, como o resto do app) */
export function formatData(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(mb < 10 ? 1 : 0).replace('.', ',')} MB`
}

/** "4,8 q/s · 3,2 MB nesta sessão" */
export function footerText(rate: number, bytes: number): string {
  const q = rate >= 10 ? Math.round(rate).toString() : rate.toFixed(1).replace('.', ',')
  return `${q} q/s · ${formatData(bytes)} nesta sessão`
}

// ---------- Economia de dados ----------

export const SAVE_KEY = 'notch.screen.save.v1'

interface Connection {
  saveData?: boolean
  type?: string
}

/** Padrão da economia: ligada se o aparelho pede economia de dados ou está no 4G/5G (`type === 'cellular'`, quando o navegador diz) */
export function defaultSave(connection: Connection | null | undefined): boolean {
  return connection?.saveData === true || connection?.type === 'cellular'
}

/** Preferência guardada ('1' liga, '0' desliga); sem nada guardado vale o padrão */
export function readSave(storage: Pick<Storage, 'getItem'> | null, connection: Connection | null | undefined): boolean {
  let stored: string | null = null
  try {
    stored = storage?.getItem(SAVE_KEY) ?? null
  } catch {
    // armazenamento bloqueado
  }
  if (stored === '1') return true
  if (stored === '0') return false
  return defaultSave(connection)
}

export function writeSave(storage: Pick<Storage, 'setItem'> | null, on: boolean): void {
  try {
    storage?.setItem(SAVE_KEY, on ? '1' : '0')
  } catch {
    // armazenamento bloqueado: vale só até fechar a tela
  }
}

/** O único dado desta tela que fica no aparelho: o booleano da economia de dados (nunca quadro, texto digitado nem endereço) */
const deviceStorage = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null // acessar o armazenamento já pode lançar (modo restrito)
  }
}

/** A economia de dados deste aparelho agora (guardada, ou o padrão pelo `navigator.connection`) */
export function loadSave(): boolean {
  const connection = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { connection?: Connection }).connection
  return readSave(deviceStorage(), connection)
}

export function storeSave(on: boolean): void {
  writeSave(deviceStorage(), on)
}

// ---------- Modo do controle (toque direto ou touchpad) ----------

export const MODE_KEY = 'notch.screen.mode.v1'

/** 'pad' = touchpad dentro da tela; qualquer outra coisa (ou nada guardado) = toque direto, o padrão de sempre */
export function readMode(storage: Pick<Storage, 'getItem'> | null): 'direct' | 'pad' {
  try {
    return storage?.getItem(MODE_KEY) === 'pad' ? 'pad' : 'direct'
  } catch {
    return 'direct' // armazenamento bloqueado
  }
}

export function writeMode(storage: Pick<Storage, 'setItem'> | null, mode: 'direct' | 'pad'): void {
  try {
    storage?.setItem(MODE_KEY, mode)
  } catch {
    // armazenamento bloqueado: vale só até fechar a tela
  }
}

/** O modo de controle deste aparelho (a única outra coisa guardada aqui, além da economia de dados) */
export function loadMode(): 'direct' | 'pad' {
  return readMode(deviceStorage())
}

export function storeMode(mode: 'direct' | 'pad'): void {
  writeMode(deviceStorage(), mode)
}
