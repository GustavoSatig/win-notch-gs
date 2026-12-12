// Link e arquivo mandados pelo celular (Compartilhar do Android): o que o host manda (phoneInbox), o que vira cartão e os textos.
// Funções puras (só import type): rodam também no node --test (tools/testes/compartilhar.test.mjs)

export type PhoneInboxItem =
  | { id: string; kind: 'link'; at: number; host: string; url: string; state: 'asking' | 'opened' | 'dismissed' }
  | { id: string; kind: 'file'; at: number; name: string; size: number; risky: boolean; state: 'receiving' | 'saved' | 'failed' | 'seen' }

/** Quanto o cartão de um arquivo recebido fica à mostra (o do link fica até responder ou vencer: o host vence em 2 min) */
export const INBOX_FILE_CARD_MS = 5000

const ID_RE = /^[\w-]{8,64}$/
const LINK_STATES = ['asking', 'opened', 'dismissed']
const FILE_STATES = ['receiving', 'saved', 'failed', 'seen']
const num = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback)
// eslint-disable-next-line no-control-regex -- texto vindo do PC: controle nunca chega à tela
const str = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max) : '')

/** A lista do host conferida item a item (item torto some). Endereço só passa se for http/https; o resto do texto vai cortado */
export function parsePhoneInbox(message: { items?: unknown }): PhoneInboxItem[] {
  if (!Array.isArray(message.items)) return []
  const out: PhoneInboxItem[] = []
  for (const raw of message.items.slice(0, 10)) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (typeof r.id !== 'string' || !ID_RE.test(r.id)) continue
    if (r.kind === 'link' && typeof r.url === 'string' && /^https?:\/\//i.test(r.url) && r.url.length <= 2048 && LINK_STATES.includes(String(r.state))) {
      out.push({ id: r.id, kind: 'link', at: num(r.at), host: str(r.host, 255), url: r.url, state: r.state as 'asking' | 'opened' | 'dismissed' })
    } else if (r.kind === 'file' && FILE_STATES.includes(String(r.state))) {
      out.push({ id: r.id, kind: 'file', at: num(r.at), name: str(r.name, 255) || 'arquivo', size: num(r.size), risky: r.risky === true, state: r.state as 'receiving' | 'saved' | 'failed' | 'seen' })
    }
  }
  return out
}

/** Primeiro link esperando resposta (o mais antigo) */
export function pendingLink(items: PhoneInboxItem[], closed: ReadonlySet<string> = new Set()): Extract<PhoneInboxItem, { kind: 'link' }> | null {
  for (const i of items) if (i.kind === 'link' && i.state === 'asking' && !closed.has(i.id)) return i
  return null
}

/**
 * O que o cartão mostra agora: link esperando vence; senão o arquivo que acabou de chegar (ou falhou) e ainda não foi fechado.
 * `shownAt` = quando a interface viu o item mudar (relógio do notch, não o do host), para o arquivo durar INBOX_FILE_CARD_MS.
 */
export function inboxCard(items: PhoneInboxItem[], closed: ReadonlySet<string>, shownAt: ReadonlyMap<string, number>, now: number): PhoneInboxItem | null {
  const link = pendingLink(items, closed)
  if (link) return link
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item.kind !== 'file' || (item.state !== 'saved' && item.state !== 'failed') || closed.has(item.id)) continue
    const seen = shownAt.get(`${item.id}|${item.state}`)
    if (seen !== undefined && now - seen < INBOX_FILE_CARD_MS) return item
  }
  return null
}

/** "2,1 MB", "340 KB", "12 B" */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1).replace('.', ',')} GB`
}

/** Título do cartão do link */
export const LINK_HEADLINE = 'Abrir link do celular?'

/** Título e linha de baixo do cartão de arquivo */
export function fileCardText(item: Extract<PhoneInboxItem, { kind: 'file' }>): { title: string; sub: string } {
  if (item.state === 'failed') return { title: 'Não consegui guardar o arquivo do celular', sub: item.name }
  return {
    title: `Chegou do celular: ${item.name}`,
    sub: item.risky ? 'Programa ou script: guardado sem abrir' : formatBytes(item.size),
  }
}
