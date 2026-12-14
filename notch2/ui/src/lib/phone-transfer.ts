// Área de transferência com o celular (só texto, sempre por botão): textos da tela e o parse do que o host manda em phoneTransfer.
// Funções puras (só import type): rodam também no node --test (tools/testes/area.test.mjs). Contrato: CONTRATOS.md §2.11
import type { PhoneTransferInboxItem, PhoneTransferOut, PhoneTransferRefusal } from '../contracts/messages'

/** Tamanho máximo do texto (caracteres UTF-16): igual ao do host e da ponte */
export const CLIP_MAX = 20_000
/** Quanto o cartão "Texto do celular copiado" fica no notch */
export const CLIP_CARD_MS = 3_000
/** Quanto a recusa ("O app marcou o texto como senha") fica na tela depois de recebida */
export const REFUSED_SHOW_MS = 6_000
/** "Copiado no celular" e "Venceu" voltam ao texto de repouso depois disto (o host guarda o estado até o próximo envio) */
export const OUT_STALE_MS = 10 * 60_000
/** Item da caixa que chegou há mais que isto não ganha cartão (a interface reabriu com a caixa já cheia) */
export const INBOX_FRESH_MS = 10_000

export interface PhoneTransferInfo {
  out: PhoneTransferOut | null
  /** o que o celular mandou ao PC (mais novo primeiro, até 10): id, quando e quantos caracteres; nunca o texto */
  inbox: PhoneTransferInboxItem[]
}

export const EMPTY_TRANSFER: PhoneTransferInfo = { out: null, inbox: [] }

const STATES: PhoneTransferOut['state'][] = ['reading', 'waiting', 'downloading', 'taken', 'expired', 'canceled', 'refused']
const REFUSALS: PhoneTransferRefusal[] = ['vazio', 'grande', 'sensivel', 'sem-aparelho', 'desligada', 'pasta', 'link', 'protegido', 'sem-leitura', 'ocupado']
/** Arquivo: tamanho máximo (igual ao do host e da ponte) */
export const FILE_MAX = 100 * 1024 * 1024
/** O link do arquivo vale 10 min na ponte */
export const FILE_TTL_MIN = 10

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Mensagem do host -> estado limpo (o que vier fora do formato vira "sem envio" e "caixa vazia") */
export function parseTransferMessage(raw: { out?: unknown; inbox?: unknown }): PhoneTransferInfo {
  const o = raw.out && typeof raw.out === 'object' ? (raw.out as Record<string, unknown>) : null
  let out: PhoneTransferOut | null = null
  if (o && STATES.includes(o.state as PhoneTransferOut['state'])) {
    const file = o.kind === 'file'
    const state = o.state as PhoneTransferOut['state']
    // estados que só existem de um lado: texto nunca "baixa" nem "cancela"; arquivo nunca "lê"
    if (file ? state !== 'reading' : state !== 'downloading' && state !== 'canceled') {
      out = { kind: file ? 'file' : 'clip', state }
      if (REFUSALS.includes(o.reason as PhoneTransferRefusal)) out.reason = o.reason as PhoneTransferRefusal
      const by = str(o.by, 40)
      if (by) out.by = by
      if (file) {
        const name = str(o.name, 120)
        if (name) out.name = name
        if (typeof o.size === 'number' && Number.isFinite(o.size) && o.size >= 0 && o.size <= FILE_MAX) out.size = Math.round(o.size)
      }
    }
  }
  const inbox: PhoneTransferInboxItem[] = []
  for (const item of Array.isArray(raw.inbox) ? raw.inbox : []) {
    if (!item || typeof item !== 'object' || inbox.length >= 10) continue
    const r = item as Record<string, unknown>
    const length = typeof r.length === 'number' && Number.isInteger(r.length) ? r.length : -1
    if (typeof r.id !== 'string' || !/^[a-f0-9]{16}$/.test(r.id) || length < 0 || length > CLIP_MAX) continue
    inbox.push({ id: r.id, kind: 'clip', at: str(r.at, 40), length })
  }
  return { out, inbox }
}

/** "1 caractere", "123 caracteres", "12 345 caracteres" */
export function lengthText(length: number): string {
  const n = Math.max(0, Math.round(length))
  const digits = n >= 10_000 ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : String(n)
  return `${digits} ${n === 1 ? 'caractere' : 'caracteres'}`
}

/** Linha do cartão do notch quando o celular manda um texto: o conteúdo nunca aparece */
export function clipCardText(item: Pick<PhoneTransferInboxItem, 'length'>): string {
  return `Texto do celular copiado · ${lengthText(item.length)}`
}

export const REFUSAL_TEXT: Record<PhoneTransferRefusal, string> = {
  vazio: 'Não há texto copiado no PC.',
  grande: 'O texto tem mais de 20 000 caracteres. Não mandei.',
  sensivel: 'O app marcou o texto como senha. Não mandei.',
  'sem-aparelho': 'Nenhum celular pareado.',
  desligada: 'O celular está desligado ou a ponte parou.',
  // só do arquivo (o texto nunca recebe estes motivos)
  pasta: 'Isso é uma pasta. Só arquivos.',
  link: 'Atalho ou arquivo só na nuvem. Não mandei.',
  protegido: 'Arquivo do próprio notch ou da pasta .ssh. Não mandei.',
  'sem-leitura': 'Não consegui ler o arquivo. Não mandei.',
  ocupado: 'Já há um arquivo esperando o celular.',
}

export type LineTone = 'idle' | 'busy' | 'ok' | 'warn'

export const IDLE_LINE = 'Copie um texto no PC e mande para o celular.'

/** Linha de estado do envio PC → celular. `age` = ms desde que o host contou o estado (recusa, copiado e venceu saem de cena com o tempo) */
export function outLine(out: PhoneTransferOut | null, age = 0): { text: string; tone: LineTone } {
  if (!out || out.kind === 'file') return { text: IDLE_LINE, tone: 'idle' } // o arquivo tem a linha dele (fileLine)
  switch (out.state) {
    case 'reading':
      return { text: 'Lendo o texto copiado…', tone: 'busy' }
    case 'waiting':
      return { text: 'Esperando o celular…', tone: 'busy' }
    case 'taken':
      return age > OUT_STALE_MS ? { text: IDLE_LINE, tone: 'idle' } : { text: `Copiado no ${out.by || 'celular'}`, tone: 'ok' }
    case 'expired':
      return age > OUT_STALE_MS ? { text: IDLE_LINE, tone: 'idle' } : { text: 'Venceu (2 min). Mande de novo se ainda precisar.', tone: 'warn' }
    case 'refused':
      return age > REFUSED_SHOW_MS ? { text: IDLE_LINE, tone: 'idle' } : { text: out.reason ? REFUSAL_TEXT[out.reason] : 'Não mandei.', tone: 'warn' }
    default:
      return { text: IDLE_LINE, tone: 'idle' }
  }
}

export const FILE_IDLE_LINE = 'Arraste um arquivo para a pílula ou escolha um aqui.'

/** "850 B", "12 KB", "1,5 MB", "100 MB" */
export function sizeText(bytes: number): string {
  const b = Math.max(0, Math.round(bytes))
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`
  const mb = b / (1024 * 1024)
  return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`.replace('.', ',')
}

/** "relatorio.pdf (1,5 MB)": o nome é cortado no meio quando passa de `max`, mantendo a extensão */
export function fileLabel(out: Pick<PhoneTransferOut, 'name' | 'size'>, max = 28): string {
  const raw = out.name || 'arquivo'
  let name = raw
  if (raw.length > max) {
    const dot = raw.lastIndexOf('.')
    const ext = dot > 0 && raw.length - dot <= 8 ? raw.slice(dot) : ''
    name = `${raw.slice(0, Math.max(4, max - ext.length - 1))}…${ext}`
  }
  return typeof out.size === 'number' ? `${name} (${sizeText(out.size)})` : name
}

/** Linha de estado do arquivo PC → celular (mesmo jeito da linha do texto) */
export function fileLine(out: PhoneTransferOut | null, age = 0): { text: string; tone: LineTone } {
  if (!out || out.kind !== 'file') return { text: FILE_IDLE_LINE, tone: 'idle' }
  const idle = { text: FILE_IDLE_LINE, tone: 'idle' as LineTone }
  switch (out.state) {
    case 'waiting':
      return { text: `Esperando o celular baixar ${fileLabel(out)}`, tone: 'busy' }
    case 'downloading':
      return { text: `${out.by || 'O celular'} está baixando ${fileLabel(out)}`, tone: 'busy' }
    case 'taken':
      return age > OUT_STALE_MS ? idle : { text: `${out.by || 'O celular'} baixou ${fileLabel(out)}`, tone: 'ok' }
    case 'expired':
      return age > OUT_STALE_MS ? idle : { text: `Venceu (${FILE_TTL_MIN} min). Mande de novo se ainda precisar.`, tone: 'warn' }
    case 'canceled':
      return age > REFUSED_SHOW_MS ? idle : { text: 'Cancelado. O link foi apagado.', tone: 'warn' }
    case 'refused': {
      if (age > REFUSED_SHOW_MS) return idle
      const text = out.reason === 'grande' ? 'O arquivo passa de 100 MB. Não mandei.' : out.reason ? REFUSAL_TEXT[out.reason] : 'Não mandei.'
      return { text, tone: 'warn' }
    }
    default:
      return idle
  }
}

/** O arquivo ainda espera o celular (esperando ou baixando): aparece o [Cancelar] e o botão de mandar fica parado */
export function fileActive(out: PhoneTransferOut | null): boolean {
  return !!out && out.kind === 'file' && (out.state === 'waiting' || out.state === 'downloading')
}

/** Ponto do botão da aba Note: só enquanto espera o celular pegar (o texto ou o arquivo) */
export function outDot(out: PhoneTransferOut | null): { color: string; label: string } | null {
  if (!out) return null
  if (out.kind === 'file') return fileActive(out) ? { color: '#FBBF24', label: 'Esperando o celular baixar o arquivo' } : null
  return out.state === 'waiting' || out.state === 'reading' ? { color: '#FBBF24', label: 'Esperando o celular pegar o texto' } : null
}

/** Primeiro item da caixa que ainda não foi visto e chegou há pouco (o cartão de 3 s); `seen` é atualizado com todos os ids da caixa */
export function freshInboxItem(inbox: readonly PhoneTransferInboxItem[], seen: Set<string>, now: number): PhoneTransferInboxItem | null {
  let found: PhoneTransferInboxItem | null = null
  for (const item of inbox) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    const at = Date.parse(item.at)
    if (found === null && Number.isFinite(at) && now - at <= INBOX_FRESH_MS && at - now <= INBOX_FRESH_MS) found = item
  }
  return found
}
