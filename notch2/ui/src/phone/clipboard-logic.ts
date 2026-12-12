import { CLIP_MAX, lengthText } from '../lib/phone-transfer'

// Área de transferência no celular (PC → celular e celular → PC): funções puras, sem DOM nem rede (rodam no node --test: tools/testes/area.test.mjs).
// O texto passa só pela memória da página: nunca vai para localStorage, IndexedDB, cache nem log. Contrato: CONTRATOS.md §9 (rotas /api/clipboard)

export { CLIP_MAX }

/** O que a ponte diz do texto que o PC deixou para este celular: nunca o texto (só o id, o tamanho e a hora) */
export interface ClipInfo {
  id: string
  length: number
  createdAt: string
}

/** GET /api/clipboard (200) -> faixa; 204 e o que vier fora do formato = null (nada esperando) */
export function parseClipInfo(json: unknown): ClipInfo | null {
  const o = json && typeof json === 'object' ? (json as Record<string, unknown>) : null
  if (!o || typeof o.id !== 'string' || !/^[0-9a-f]{16}$/.test(o.id)) return null
  const length = typeof o.length === 'number' && Number.isInteger(o.length) ? o.length : -1
  if (length < 1 || length > CLIP_MAX) return null
  return { id: o.id, length, createdAt: typeof o.createdAt === 'string' ? o.createdAt.slice(0, 40) : '' }
}

/** "Texto do PC (123 caracteres)" */
export const stripTitle = (info: Pick<ClipInfo, 'length'>): string => `Texto do PC (${lengthText(info.length)})`

export type ClipErrorKind = 'network' | 'revoked' | 'owner' | 'gone' | 'closed' | 'off' | 'failed' | 'rate' | 'big' | 'invalid' | 'noanswer' | 'server'

export const CLIP_ERROR_TEXT: Record<ClipErrorKind, string> = {
  network: 'Sem conexão com o PC. Confira se o Tailscale está ligado no celular e o notch aberto no PC.',
  revoked: 'Conecte de novo pelo QR do notch (Ajustes › Celular).',
  owner: 'Esta conta do Tailscale não é a dona deste PC.',
  gone: 'Esse texto já foi copiado ou venceu (2 min). Peça de novo no notch.',
  closed: 'O notch está fechado no PC. Abra o notch e tente de novo.',
  off: 'A área de transferência não está ligada no PC.',
  failed: 'O PC não conseguiu copiar o texto. Tente de novo.',
  rate: 'Muitos envios seguidos. Espere um minuto e tente de novo.',
  big: 'O texto é grande demais (o limite é 20 000 caracteres).',
  invalid: 'Texto vazio ou inválido. Copie um texto e tente de novo.',
  noanswer: 'O PC não respondeu. Tente de novo.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Status HTTP + erro do corpo -> motivo em palavras (as rotas /api/clipboard e /api/clipboard/take) */
export function clipErrorKind(status: number, error: unknown): ClipErrorKind {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 410) return 'gone'
  if (status === 413) return 'big'
  if (status === 429) return 'rate'
  if (status === 504) return 'noanswer'
  if (status === 400) return error === 'texto' ? 'invalid' : 'server'
  if (status === 409) return error === 'fechado' ? 'closed' : error === 'desligada' ? 'off' : 'failed'
  return 'server'
}

/** O texto do celular pode ir ao PC? A mesma regra da ponte: sem NUL, com alguma coisa além de espaço, até 20 000 caracteres (o fim de linha do Windows conta como um) */
export function sendProblem(text: string): 'vazio' | 'grande' | 'invalido' | null {
  if (text.includes('\u0000')) return 'invalido'
  const clean = text.replace(/\r\n/g, '\n')
  if (clean.trim() === '') return 'vazio'
  return clean.length > CLIP_MAX ? 'grande' : null
}

export const SEND_PROBLEM_TEXT = { vazio: 'Não há texto para mandar.', grande: CLIP_ERROR_TEXT.big, invalido: CLIP_ERROR_TEXT.invalid } as const

/** Quanto "Copiado" e "Mandado" ficam na tela */
export const DONE_MS = 4000

export const SENT_TEXT = 'Mandado: o texto já está na área de transferência do PC.'
export const COPIED_TEXT = 'Copiado. É só colar.'
export const FALLBACK_HINT = 'Toque e segure no texto para copiar.'
export const PASTE_HINT = 'O navegador não deixou ler a área de transferência. Cole o texto aqui e toque em Mandar.'

/** Faixa e botão de copiar: o navegador sabe copiar com uma promessa (ClipboardItem)? Sem isso o texto vai para o campo de "Toque e segure" */
export function canCopyWithPromise(env: { ClipboardItem?: unknown; clipboard?: { write?: unknown } | null }): boolean {
  return typeof env.ClipboardItem === 'function' && typeof env.clipboard?.write === 'function'
}

/** Só o que o celular mostrou ao PC e nunca mais (ids já descartados nesta página): o "Descartar" esconde o aviso sem gastar o texto no PC */
export function visibleClip(info: ClipInfo | null, dismissed: ReadonlySet<string>): ClipInfo | null {
  return info && !dismissed.has(info.id) ? info : null
}
