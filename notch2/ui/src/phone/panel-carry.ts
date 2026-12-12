import { bytesToUrlBase64, hostTailnet, isNoteHost, parseNoteHash, parsePairHash, type ApiErrorKind } from './phone-logic'
import { MAX_NOTES, newNoteId, readTailnetFields, type PanelNote, type RemovalRisk, type TailnetNote } from './panel-store'

// Levar o painel para outro endereço. Os tokens dos notes ficam no localStorage e no IndexedDB POR ORIGEM (endereço): abrir o app por outro
// endereço começa com o painel vazio, e remover o app antigo perde os pareamentos. O link leva os notes de um endereço para o outro:
//   https://<outro note>/#painel=<pacote>&k=<chave>
// - tudo vai no FRAGMENTO (depois do #): o navegador nunca o manda ao servidor, nem no Referer;
// - o pacote é o JSON dos notes (endereço, nome, token, id do aparelho) cifrado com AES-GCM de 256 bits; a chave é aleatória e vai em outra
//   parte do fragmento (`k=`, depois do pacote): um pedaço do link visto sozinho (histórico, print cortado) não mostra nenhum token;
// - o pacote leva a hora em que foi gerado e vale 10 minutos. A validade é conferida só no celular (a ponte não sabe do link): é para o
//   link esquecido numa conversa ou num histórico não servir depois, não uma trava do token;
// - quem tem o link INTEIRO tem acesso a todos os notes: o texto da tela pede para não enviar a ninguém;
// - o fragmento é limpo do endereço (history.replaceState) assim que a página abre, antes de ler qualquer coisa.
// Lógica pura (WebCrypto entra por parâmetro nos testes). A tela fica em carry.tsx.

export const CARRY_TTL_MS = 10 * 60 * 1000
/** Relógio adiantado entre quem gerou e quem abriu (o mesmo celular, em geral): até 1 minuto de folga para o futuro */
export const CARRY_SKEW_MS = 60 * 1000
const CARRY_VERSION = 1
const KEY_BYTES = 32
const IV_BYTES = 12
const TAG_BYTES = 16

const BLOB_RE = /^[A-Za-z0-9_-]{40,16000}$/
const KEY_RE = /^[A-Za-z0-9_-]{43}$/

/** Um note como viaja no pacote: tudo o que o painel guarda dele, menos o id local */
export type CarryNote = Omit<TailnetNote, 'id' | 'kind'>

/** Os notes com conexão do painel (o "sem Tailscale" não tem token nem endereço: não viaja) */
export function carryNotes(notes: readonly PanelNote[]): CarryNote[] {
  const out: CarryNote[] = []
  for (const n of notes) {
    if (n.kind !== 'tailnet') continue
    out.push({ host: n.host, label: n.label, pcName: n.pcName, token: n.token, deviceId: n.deviceId, deviceName: n.deviceName, addedAt: n.addedAt })
  }
  return out
}

/** Para onde levar: os outros notes do painel (o app deles abre no endereço de cada um) */
export function carryTargets(notes: readonly PanelNote[], panelHost: string): { host: string; label: string }[] {
  const out: { host: string; label: string }[] = []
  for (const n of notes) if (n.kind === 'tailnet' && n.host !== panelHost) out.push({ host: n.host, label: n.label })
  return out
}

export type CarryTargetError = 'formato' | 'rede' | 'igual'

/** Endereço digitado como destino (`avell.tail1234.ts.net`, com ou sem https:// e barra): precisa ser de note, da mesma tailnet, e outro que o de agora */
export function parseCarryTarget(text: string, panelHost: string): { ok: true; host: string } | { ok: false; error: CarryTargetError } {
  const raw = String(text ?? '').trim()
  if (raw.length === 0 || raw.length > 200) return { ok: false, error: 'formato' }
  let host = raw
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      if (url.username || url.password) return { ok: false, error: 'formato' }
      host = url.host
    } catch {
      return { ok: false, error: 'formato' }
    }
  }
  host = host.replace(/\/+$/, '').toLowerCase()
  if (!isNoteHost(host)) return { ok: false, error: 'formato' }
  const own = hostTailnet(panelHost)
  if (!own || hostTailnet(host) !== own) return { ok: false, error: 'rede' }
  if (host === panelHost) return { ok: false, error: 'igual' }
  return { ok: true, host }
}

export const CARRY_TARGET_ERROR_TEXT: Record<CarryTargetError, string> = {
  formato: 'Esse endereço não é de um note. Ele termina em .ts.net (por exemplo, thinkpad.tail1234.ts.net).',
  rede: 'Esse endereço é de outra tailnet. O painel só conversa com notes da mesma tailnet deste celular.',
  igual: 'Esse é o endereço deste app. Escolha o endereço onde você quer abrir o painel.',
}

// ---------- base64url e WebCrypto ----------

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null
  try {
    const binary = atob((text + '='.repeat((4 - (text.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
    const out = new Uint8Array(new ArrayBuffer(binary.length))
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

/** O que os testes trocam: relógio, aleatório e WebCrypto */
export interface CarryDeps {
  now?: () => number
  random?: (bytes: number) => Uint8Array<ArrayBuffer>
  subtle?: SubtleCrypto
}

const defaultRandom = (bytes: number): Uint8Array<ArrayBuffer> => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(bytes)))
const defaultSubtle = (): SubtleCrypto | null => (typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null)

export type CarryBuildError = 'vazio' | 'destino' | 'crypto'
export type CarryBuildResult = { ok: true; url: string; expiresAt: number } | { ok: false; error: CarryBuildError }

/** Link para abrir o painel em `targetHost`. Erros: `vazio` (nenhum note com conexão), `destino` (endereço que não é de note), `crypto` (navegador sem WebCrypto) */
export async function buildCarryLink(notes: readonly PanelNote[], targetHost: string, deps: CarryDeps = {}): Promise<CarryBuildResult> {
  const carried = carryNotes(notes)
  if (carried.length === 0) return { ok: false, error: 'vazio' }
  if (!isNoteHost(targetHost)) return { ok: false, error: 'destino' }
  const subtle = deps.subtle ?? defaultSubtle()
  if (!subtle) return { ok: false, error: 'crypto' }
  const random = deps.random ?? defaultRandom
  const now = (deps.now ?? Date.now)()
  try {
    const keyBytes = random(KEY_BYTES)
    const iv = random(IV_BYTES)
    const key = await subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt'])
    const plain = new TextEncoder().encode(JSON.stringify({ v: CARRY_VERSION, t: now, notes: carried }))
    const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, plain))
    const blob = new Uint8Array(new ArrayBuffer(IV_BYTES + sealed.length))
    blob.set(iv, 0)
    blob.set(sealed, IV_BYTES)
    const scheme = targetHost.startsWith('127.0.0.1:') ? 'http' : 'https'
    return { ok: true, url: `${scheme}://${targetHost}/#painel=${bytesToUrlBase64(blob)}&k=${bytesToUrlBase64(keyBytes)}`, expiresAt: now + CARRY_TTL_MS }
  } catch {
    return { ok: false, error: 'crypto' }
  }
}

/** `#painel=<pacote>&k=<chave>` -> as duas partes (só o formato; nada é aberto aqui); outra coisa = null */
export function parseCarryHash(hash: string): { blob: string; key: string } | null {
  const match = /^#painel=([A-Za-z0-9_-]+)&k=([A-Za-z0-9_-]+)$/.exec(hash)
  if (!match || !BLOB_RE.test(match[1]) || !KEY_RE.test(match[2])) return null
  return { blob: match[1], key: match[2] }
}

export type CarryOpenError = 'formato' | 'chave' | 'vencido'
export type CarryOpenResult = { ok: true; notes: CarryNote[]; foreign: number } | { ok: false; error: CarryOpenError }

/**
 * Abre o pacote: decifra, confere versão, validade e cada note (endereço de note, token no formato da ponte). Note de OUTRA tailnet que a do
 * app aberto é descartado (a ponte dele recusa a origem), e só entram até 8. `formato` = cortado ou lixo · `chave` = a chave não abre (link
 * alterado ou colado pela metade) · `vencido` = passou de 10 minutos (ou a hora é do futuro).
 */
export async function openCarry(blob: string, key: string, panelHost: string, deps: CarryDeps = {}): Promise<CarryOpenResult> {
  const bytes = BLOB_RE.test(blob) ? fromBase64Url(blob) : null
  const keyBytes = KEY_RE.test(key) ? fromBase64Url(key) : null
  if (!bytes || bytes.length < IV_BYTES + TAG_BYTES + 2 || !keyBytes || keyBytes.length !== KEY_BYTES) return { ok: false, error: 'formato' }
  const subtle = deps.subtle ?? defaultSubtle()
  if (!subtle) return { ok: false, error: 'formato' }
  let plain: ArrayBuffer
  try {
    const aes = await subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['decrypt'])
    plain = await subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES) }, aes, bytes.slice(IV_BYTES))
  } catch {
    return { ok: false, error: 'chave' }
  }
  let json: unknown
  try {
    json = JSON.parse(new TextDecoder().decode(plain))
  } catch {
    return { ok: false, error: 'formato' }
  }
  const pack = json as { v?: unknown; t?: unknown; notes?: unknown } | null
  if (!pack || pack.v !== CARRY_VERSION || typeof pack.t !== 'number' || !Number.isFinite(pack.t) || !Array.isArray(pack.notes)) return { ok: false, error: 'formato' }
  const age = (deps.now ?? Date.now)() - pack.t
  if (age > CARRY_TTL_MS || age < -CARRY_SKEW_MS) return { ok: false, error: 'vencido' }
  const own = hostTailnet(panelHost)
  const notes: CarryNote[] = []
  let foreign = 0
  for (const raw of pack.notes.slice(0, MAX_NOTES)) {
    const fields = readTailnetFields(raw)
    if (!fields || notes.some((n) => n.host === fields.host)) continue
    if (!own || hostTailnet(fields.host) !== own) {
      foreign++
      continue
    }
    notes.push(fields)
  }
  return { ok: true, notes, foreign }
}

export const CARRY_ERROR_TEXT: Record<CarryOpenError, string> = {
  formato: 'Esse link está incompleto ou foi cortado. Gere outro no app antigo (Painel › Levar o painel para outro endereço) e copie o link inteiro.',
  chave: 'Não consegui abrir o link: a chave não confere (link alterado ou colado pela metade). Gere outro no app antigo.',
  vencido: 'Esse link venceu (vale 10 minutos). Gere outro no app antigo.',
}

// ---------- importar ----------

/** Resultado de conferir um note do pacote com `GET /api/state`: ok = respondeu · unverified = sem resposta agora (desligado, sem Tailscale) · rejected = o acesso não vale mais (401/403) */
export type CarryCheck = 'ok' | 'unverified' | 'rejected'

export function classifyCheck(result: { ok: true } | { ok: false; error: ApiErrorKind }): CarryCheck {
  if (result.ok) return 'ok'
  return result.error === 'revoked' || result.error === 'owner' ? 'rejected' : 'unverified'
}

/** Os notes do pacote que o painel ainda não tem (o endereço decide: note repetido não muda, nem o token) */
export function carryMissing(existing: readonly PanelNote[], incoming: readonly CarryNote[]): CarryNote[] {
  return incoming.filter((n) => !existing.some((e) => e.kind === 'tailnet' && e.host === n.host))
}

export interface MergeResult {
  notes: PanelNote[]
  added: TailnetNote[]
  /** endereços que já estavam no painel (ficam como estão) */
  repeated: string[]
  /** endereços que não couberam (o painel tem no máximo 8 notes) */
  full: string[]
}

/** Junta os notes do pacote ao painel: o que já tem o mesmo endereço fica como está; o resto entra com id novo e sem passar de 8 */
export function mergeCarried(existing: readonly PanelNote[], incoming: readonly CarryNote[], deps: { random?: () => Uint8Array } = {}): MergeResult {
  let notes: PanelNote[] = [...existing]
  const added: TailnetNote[] = []
  const repeated: string[] = []
  const full: string[] = []
  for (const raw of incoming) {
    const fields = readTailnetFields(raw)
    if (!fields) continue
    if (notes.some((n) => n.kind === 'tailnet' && n.host === fields.host)) {
      repeated.push(fields.host)
      continue
    }
    if (notes.length >= MAX_NOTES) {
      full.push(fields.host)
      continue
    }
    const note: TailnetNote = { id: newNoteId(notes, deps.random), kind: 'tailnet', ...fields }
    notes = [...notes, note]
    added.push(note)
  }
  return { notes, added, repeated, full }
}

// ---------- endereço da página ----------

/**
 * Lê o fragmento do endereço (código do QR, destino do aviso ou pacote do painel) e o apaga na hora com replaceState: o código e o pacote
 * não ficam no histórico nem em Referer, e recarregar a página não repete o pareamento nem a importação. Chamado uma vez, no primeiro desenho.
 */
export function takeInitialHash(
  loc: { hash: string; pathname: string; search: string },
  hist: { replaceState: (data: unknown, unused: string, url: string) => void },
): { pairCode: string | null; target: ReturnType<typeof parseNoteHash>; carry: { blob: string; key: string } | null } {
  const out = { pairCode: parsePairHash(loc.hash), target: parseNoteHash(loc.hash), carry: parseCarryHash(loc.hash) }
  if (loc.hash) hist.replaceState(null, '', loc.pathname + loc.search)
  return out
}

// ---------- textos ----------

export const CARRY_BUILD_ERROR_TEXT: Record<CarryBuildError, string> = {
  vazio: 'Este painel não tem nenhum note com conexão para levar.',
  destino: 'Esse endereço não é de um note.',
  crypto: 'Este navegador não consegue cifrar o pacote. Abra o app pelo Chrome (https).',
}

/** Aviso ao remover o último note com token ou o note de origem: o que se perde e o que fazer antes */
export const REMOVAL_RISK_TITLE: Record<RemovalRisk, string> = {
  last: 'Este é o último note com acesso neste celular.',
  origin: 'Este é o note de onde o app foi aberto.',
}
export const REMOVAL_RISK_TEXT =
  'Desinstalar o app ou limpar os dados do navegador apaga todos os pareamentos deste celular, e só o QR na frente de cada PC conecta de novo. Antes disso, leve o painel para outro endereço.'

/** Dica do primeiro pareamento num endereço novo: o app não lê o painel que ficou em outro endereço */
export const CARRY_HINT = 'Tem outro painel? No app antigo: Painel › Levar o painel para outro endereço.'
