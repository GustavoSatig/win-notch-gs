import { hostLabel, isNoteHost } from './phone-logic'

// Lista de notes do painel (guardada só neste aparelho, no localStorage). Lógica pura: o armazenamento entra por parâmetro (testes usam um falso).
// Cada note tem o PRÓPRIO token; o token de um note só é enviado ao endereço dele (phone-api.ts).

export const PANEL_KEY = 'notch.panel.v1'
/** Chaves da parte 1 (um note só): viram o note do endereço aberto e somem */
export const LEGACY_TOKEN_KEY = 'notch.phone.token'
export const LEGACY_PC_KEY = 'notch.phone.pc'
export const MAX_NOTES = 8
export const MAX_NOTES_TEXT = `O painel já tem ${MAX_NOTES} notes. Remova um para adicionar outro.`

export interface TailnetNote {
  id: string
  kind: 'tailnet'
  /** `<máquina>.<tailnet>.ts.net[:8443]` (ou `127.0.0.1:<porta>` nos testes locais) */
  host: string
  label: string
  pcName: string
  token: string
  /** id do aparelho na ponte do note ('' = nota migrada da parte 1, que não guardava o id) */
  deviceId: string
  /** nome que este aparelho deu no pareamento ('' = migrada) */
  deviceName: string
  addedAt: string
  /**
   * Este aparelho quer receber avisos deste note? Ligado ao "Ativar avisos", desligado ao "Desligar". É o que deixa o app recriar uma inscrição perdida
   * sem desfazer um "Desligar". Ausente = ainda não decidido: quem já tinha inscrição migra para true ao abrir (panel-push.ts). Nunca pede permissão sozinho.
   */
  wantPush?: boolean
  /** Mostrar o conteúdo (ferramenta, alvo, resumo) nos avisos deste note. Ausente = ligado. Só neste aparelho */
  noticeText?: boolean
}
/** PC sem Tailscale (o da empresa): só aparece no painel, sem conexão nenhuma */
export interface OfflineNote {
  id: string
  kind: 'offline'
  label: string
  addedAt: string
}
export type PanelNote = TailnetNote | OfflineNote

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const ID_RE = /^[a-z0-9]{6,16}$/
const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/
const DEVICE_ID_RE = /^[a-f0-9]{16}$/
const LABEL_MAX = 40

/** Nome de note/aparelho: sem controle nem <>, espaços juntos, até 40 caracteres */
export function cleanLabel(raw: unknown, fallback: string): string {
  const spaced = typeof raw === 'string' ? Array.from(raw, (ch) => (ch < ' ' || ch === '\u007f' || ch === '<' || ch === '>' ? ' ' : ch)).join('') : ''
  return spaced.replace(/\s+/g, ' ').trim().slice(0, LABEL_MAX) || fallback
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')

/** Id novo de note (8 caracteres hexadecimais) que não repete os existentes */
export function newNoteId(existing: readonly PanelNote[], random: () => Uint8Array = () => crypto.getRandomValues(new Uint8Array(4))): string {
  for (let i = 0; i < 20; i++) {
    const id = Array.from(random(), (b) => b.toString(16).padStart(2, '0')).join('')
    if (ID_RE.test(id) && !existing.some((n) => n.id === id)) return id
  }
  throw new Error('sem id livre')
}

/** Lê o JSON do localStorage: o que não bate com o formato é descartado (JSON quebrado = lista vazia); sem repetir id nem endereço; até 8 */
export function parsePanel(raw: string | null): PanelNote[] {
  if (!raw) return []
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch {
    return []
  }
  const list = (json as { v?: unknown; notes?: unknown } | null)?.notes
  if ((json as { v?: unknown } | null)?.v !== 1 || !Array.isArray(list)) return []
  const out: PanelNote[] = []
  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue
    const n = item as Record<string, unknown>
    if (typeof n.id !== 'string' || !ID_RE.test(n.id) || out.some((o) => o.id === n.id)) continue
    if (n.kind === 'offline') {
      out.push({ id: n.id, kind: 'offline', label: cleanLabel(n.label, 'PC sem Tailscale'), addedAt: text(n.addedAt, 40) })
    } else if (n.kind === 'tailnet') {
      const fields = readTailnetFields(n)
      if (!fields || out.some((o) => o.kind === 'tailnet' && o.host === fields.host)) continue
      out.push({ id: n.id, kind: 'tailnet', ...fields })
    }
    if (out.length >= MAX_NOTES) break
  }
  return out
}

/** Os campos de um note com conexão, conferidos um a um (endereço de note, token no formato da ponte); o que não bate = null. Usado ao ler o painel e ao importar de outro endereço */
export function readTailnetFields(raw: unknown): Omit<TailnetNote, 'id' | 'kind'> | null {
  if (typeof raw !== 'object' || raw === null) return null
  const n = raw as Record<string, unknown>
  if (!isNoteHost(n.host) || typeof n.token !== 'string' || !TOKEN_RE.test(n.token)) return null
  const deviceId = typeof n.deviceId === 'string' && DEVICE_ID_RE.test(n.deviceId) ? n.deviceId : ''
  const flags: Pick<TailnetNote, 'wantPush' | 'noticeText'> = {}
  if (typeof n.wantPush === 'boolean') flags.wantPush = n.wantPush
  if (typeof n.noticeText === 'boolean') flags.noticeText = n.noticeText
  return { host: n.host, label: cleanLabel(n.label, hostLabel(n.host)), pcName: text(n.pcName, 60), token: n.token, deviceId, deviceName: text(n.deviceName, LABEL_MAX), addedAt: text(n.addedAt, 40), ...flags }
}

/** Grava a lista; false = sem armazenamento (a conexão vale só até recarregar) */
export function savePanel(storage: StorageLike, notes: readonly PanelNote[]): boolean {
  try {
    storage.setItem(PANEL_KEY, JSON.stringify({ v: 1, notes }))
    return true
  } catch {
    return false
  }
}

const read = (storage: StorageLike, key: string): string | null => {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

/**
 * Lê o painel. Se sobrou o token da parte 1 (`notch.phone.token`), ele vira o note do endereço aberto (`host`) e as chaves antigas somem
 * (só depois de gravar o painel novo: sem armazenamento a migração fica para a próxima vez).
 */
export function loadPanel(storage: StorageLike, host: string, deps: { now?: () => number; random?: () => Uint8Array } = {}): PanelNote[] {
  let notes = parsePanel(read(storage, PANEL_KEY))
  const legacyToken = read(storage, LEGACY_TOKEN_KEY)
  if (legacyToken === null) return notes
  const legacyPc = read(storage, LEGACY_PC_KEY) ?? ''
  if (isNoteHost(host) && TOKEN_RE.test(legacyToken) && !notes.some((n) => n.kind === 'tailnet' && n.host === host) && notes.length < MAX_NOTES) {
    const pcName = text(legacyPc, 60)
    notes = [...notes, { id: newNoteId(notes, deps.random), kind: 'tailnet', host, label: cleanLabel(pcName, hostLabel(host)), pcName, token: legacyToken, deviceId: '', deviceName: '', addedAt: new Date((deps.now ?? Date.now)()).toISOString() }]
  }
  if (savePanel(storage, notes)) {
    try {
      storage.removeItem(LEGACY_TOKEN_KEY)
      storage.removeItem(LEGACY_PC_KEY)
    } catch {
      // as chaves velhas ficam; a próxima leitura repete a migração sem efeito
    }
  }
  return notes
}

export type AddResult = { ok: true; notes: PanelNote[]; id: string } | { ok: false; error: 'limite' }

/** Entrada de um note novo por QR. O mesmo endereço troca o acesso (token) do note que já existe, sem mudar nome nem posição */
export function addTailnetNote(
  notes: readonly PanelNote[],
  input: { host: string; token: string; pcName: string; deviceId: string; deviceName: string },
  deps: { now?: () => number; random?: () => Uint8Array } = {},
): AddResult {
  const at = new Date((deps.now ?? Date.now)()).toISOString()
  const pcName = text(input.pcName, 60)
  const deviceName = cleanLabel(input.deviceName, '')
  const deviceId = DEVICE_ID_RE.test(input.deviceId) ? input.deviceId : ''
  const existing = notes.find((n): n is TailnetNote => n.kind === 'tailnet' && n.host === input.host)
  if (existing) {
    return { ok: true, id: existing.id, notes: notes.map((n) => (n.id === existing.id ? { ...existing, token: input.token, pcName: pcName || existing.pcName, deviceId, deviceName, addedAt: at } : n)) }
  }
  if (notes.length >= MAX_NOTES) return { ok: false, error: 'limite' }
  const id = newNoteId(notes, deps.random)
  return { ok: true, id, notes: [...notes, { id, kind: 'tailnet', host: input.host, label: cleanLabel(pcName, hostLabel(input.host)), pcName, token: input.token, deviceId, deviceName, addedAt: at }] }
}

/** "Note sem Tailscale": só um cartão com o nome (PC da empresa) */
export function addOfflineNote(notes: readonly PanelNote[], label: string, deps: { now?: () => number; random?: () => Uint8Array } = {}): AddResult {
  if (notes.length >= MAX_NOTES) return { ok: false, error: 'limite' }
  const id = newNoteId(notes, deps.random)
  return { ok: true, id, notes: [...notes, { id, kind: 'offline', label: cleanLabel(label, 'PC sem Tailscale'), addedAt: new Date((deps.now ?? Date.now)()).toISOString() }] }
}

/** Anota se o aparelho quer avisos neste note (nada muda se já era assim) */
export const setWantPush = (notes: readonly PanelNote[], id: string, want: boolean): PanelNote[] =>
  notes.map((n) => (n.id === id && n.kind === 'tailnet' && n.wantPush !== want ? { ...n, wantPush: want } : n))

/** Liga ou desliga o texto nos avisos deste note (só neste aparelho). Ligado é o padrão: ausente já vale ligado, então nada muda para quem nunca mexeu */
export const setNoticeText = (notes: readonly PanelNote[], id: string, on: boolean): PanelNote[] =>
  notes.map((n) => (n.id === id && n.kind === 'tailnet' && (n.noticeText ?? true) !== on ? { ...n, noticeText: on } : n))

export const removeNote = (notes: readonly PanelNote[], id: string): PanelNote[] => notes.filter((n) => n.id !== id)

export const renameNote = (notes: readonly PanelNote[], id: string, label: string): PanelNote[] =>
  notes.map((n) => (n.id === id ? { ...n, label: cleanLabel(label, n.kind === 'tailnet' ? hostLabel(n.host) : 'PC sem Tailscale') } : n))

/**
 * O que tirar este note do painel faz perder: `last` = é o último note com token deste celular; `origin` = é o note de onde o app foi aberto
 * (o endereço da página). Os dois casos avisam que desinstalar o app ou limpar os dados apaga os pareamentos e sugerem levar o painel para
 * outro endereço antes. Note sem Tailscale (sem token) e qualquer outro note não avisam.
 */
export type RemovalRisk = 'last' | 'origin'
export function removalRisk(notes: readonly PanelNote[], note: PanelNote, panelHost: string): RemovalRisk | null {
  if (note.kind !== 'tailnet') return null
  if (notes.filter((n) => n.kind === 'tailnet').length <= 1) return 'last'
  return note.host === panelHost ? 'origin' : null
}

/** O note que é a origem da página aberta (a PWA foi instalada nele: as chamadas dele são da mesma origem) */
export const panelNote = (notes: readonly PanelNote[], host: string): TailnetNote | undefined =>
  notes.find((n): n is TailnetNote => n.kind === 'tailnet' && n.host === host)

// ---------- abrir direto no note de sempre ----------

/** Último note aberto no detalhe: só { id, at } (nenhum texto, token nem endereço) */
export const LAST_KEY = 'notch.panel.last.v1'
/** Um note usado há menos disso abre direto, mesmo com vários no painel */
export const LAST_FRESH_MS = 10 * 60 * 1000

export interface LastNote {
  id: string
  /** Quando foi usado (ms desde 1970) */
  at: number
}

/** Lê o último note usado; qualquer coisa fora do formato (JSON quebrado, id estranho, hora inválida) = null */
export function loadLast(store: StorageLike): LastNote | null {
  try {
    const raw = store.getItem(LAST_KEY)
    if (!raw) return null
    const json = JSON.parse(raw) as { id?: unknown; at?: unknown } | null
    if (!json || typeof json.id !== 'string' || !ID_RE.test(json.id) || typeof json.at !== 'number' || !Number.isFinite(json.at) || json.at <= 0) return null
    return { id: json.id, at: json.at }
  } catch {
    return null
  }
}

/** Anota que este note foi usado agora (o armazenamento negado só faz o app abrir na lista, como antes) */
export function saveLast(store: StorageLike, id: string, now: number): void {
  if (!ID_RE.test(id)) return
  try {
    store.setItem(LAST_KEY, JSON.stringify({ id, at: Math.round(now) }))
  } catch {
    // sem armazenamento: segue sem lembrar
  }
}

/**
 * O note em que o app abre direto: o único note com Tailscale do painel, ou o último usado há menos de 10 min (e que ainda está no painel).
 * Qualquer outro caso = null (abre na lista). Hora no futuro (relógio mexido) não conta.
 */
export function startNote(notes: readonly PanelNote[], last: LastNote | null, now: number): TailnetNote | null {
  const tailnet = notes.filter((n): n is TailnetNote => n.kind === 'tailnet')
  if (notes.length === 1 && tailnet.length === 1) return tailnet[0]
  if (!last || last.at > now + 60_000 || now - last.at > LAST_FRESH_MS) return null
  return tailnet.find((n) => n.id === last.id) ?? null
}

/** Aplicativo instalado (tela inicial do Android): só nele o app abre direto no note; numa aba do navegador a lista continua sendo a porta de entrada */
export function isInstalledApp(env: { matchMedia?: (query: string) => { matches: boolean }; navigatorStandalone?: boolean }): boolean {
  try {
    return env.navigatorStandalone === true || env.matchMedia?.('(display-mode: standalone)').matches === true
  } catch {
    return false
  }
}
