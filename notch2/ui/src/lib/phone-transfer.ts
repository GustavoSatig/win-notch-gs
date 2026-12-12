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

const STATES: PhoneTransferOut['state'][] = ['reading', 'waiting', 'taken', 'expired', 'refused']
const REFUSALS: PhoneTransferRefusal[] = ['vazio', 'grande', 'sensivel', 'sem-aparelho', 'desligada']

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

/** Mensagem do host -> estado limpo (o que vier fora do formato vira "sem envio" e "caixa vazia") */
export function parseTransferMessage(raw: { out?: unknown; inbox?: unknown }): PhoneTransferInfo {
  const o = raw.out && typeof raw.out === 'object' ? (raw.out as Record<string, unknown>) : null
  let out: PhoneTransferOut | null = null
  if (o && STATES.includes(o.state as PhoneTransferOut['state'])) {
    out = { kind: 'clip', state: o.state as PhoneTransferOut['state'] }
    if (REFUSALS.includes(o.reason as PhoneTransferRefusal)) out.reason = o.reason as PhoneTransferRefusal
    const by = str(o.by, 40)
    if (by) out.by = by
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
}

export type LineTone = 'idle' | 'busy' | 'ok' | 'warn'

export const IDLE_LINE = 'Copie um texto no PC e mande para o celular.'

/** Linha de estado do envio PC → celular. `age` = ms desde que o host contou o estado (recusa, copiado e venceu saem de cena com o tempo) */
export function outLine(out: PhoneTransferOut | null, age = 0): { text: string; tone: LineTone } {
  if (!out) return { text: IDLE_LINE, tone: 'idle' }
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
  }
}

/** Ponto do botão da aba Note: só enquanto espera o celular pegar */
export function outDot(out: PhoneTransferOut | null): { color: string; label: string } | null {
  return out && (out.state === 'waiting' || out.state === 'reading') ? { color: '#FBBF24', label: 'Esperando o celular pegar o texto' } : null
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
