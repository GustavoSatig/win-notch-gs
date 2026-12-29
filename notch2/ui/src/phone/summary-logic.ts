import { parseClipInfo, type ClipInfo } from './clipboard-logic'
import { parsePc, type PcData } from './control-logic'
import { parseOutbox, type OutboxFile } from './download-logic'
import { parseState, type PhoneStateData } from './phone-logic'

// Resumo do note numa consulta só (GET /api/summary, CONTRATOS §9): funções puras, sem DOM nem rede (rodam no node --test: tools/testes/resumo.test.mjs).
// Cada pedaço tem o formato da rota de hoje, então a conferência é a mesma de sempre; o que não bate vira "sem aquele pedaço", nunca derruba a tela.

/** Tudo o que o detalhe de um note mostra e que muda sozinho */
export interface LiveSummary {
  /** Marca do resumo (16 hex); '' = veio das rotas separadas (ponte sem /api/summary) */
  etag: string
  state: PhoneStateData
  /** Números do PC e cota do Claude (null = a ponte não mandou um corpo que se entenda) */
  pc: PcData | null
  /** Texto que o PC deixou para este celular (null = nada esperando) */
  clipboard: ClipInfo | null
  /** Arquivos que o PC deixou para baixar */
  outbox: OutboxFile[]
}

const ETAG_RE = /^[0-9a-f]{16}$/

/** Corpo de GET /api/summary -> resumo. Sem o estado (ou com etag fora do formato) = null: a tela trata como erro do notch */
export function parseSummary(json: unknown): LiveSummary | null {
  if (!json || typeof json !== 'object') return null
  const r = json as Record<string, unknown>
  if (typeof r.etag !== 'string' || !ETAG_RE.test(r.etag)) return null
  const state = parseState(r.state)
  if (!state) return null
  return { etag: r.etag, state, pc: parsePc(r.pc), clipboard: parseClipInfo(r.clipboard), outbox: parseOutbox(r.outbox) }
}

/** O etag que se manda de volta à ponte (`since`): só no formato; qualquer outra coisa = sem etag (a ponte responde na hora) */
export function sinceQuery(etag: string | null): string {
  return etag && ETAG_RE.test(etag) ? `?since=${etag}` : ''
}

const PAGE_RE = /^[0-9a-f]{8}$/

/** Id desta carga da página (8 hex, `c` nas consultas do resumo e do espelho): a ponte troca a consulta antiga da mesma página pela nova. Só em memória */
export function newPageId(): string {
  try {
    const bytes = new Uint8Array(4)
    crypto.getRandomValues(bytes)
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return Math.floor(Math.random() * 0x100000000).toString(16).padStart(8, '0')
  }
}

/** O `pageshow` só recomeça a consulta quando a página volta do cache (persisted): na abertura comum ele chega logo depois do load e cortava a 1ª consulta */
export const pageShowWakes = (event: { persisted?: boolean }): boolean => event.persisted === true

/** `c` no formato da ponte, ou '' */
export const pageQuery = (pageId: string): string => (PAGE_RE.test(pageId) ? `c=${pageId}` : '')

/** Texto da consulta do resumo: `?since=<etag>&c=<id>` (cada parte só no formato; nada = '') */
export function summaryQuery(etag: string | null, pageId: string): string {
  const parts = [etag && ETAG_RE.test(etag) ? `since=${etag}` : '', pageQuery(pageId)].filter(Boolean)
  return parts.length > 0 ? `?${parts.join('&')}` : ''
}

/** Quanto o app espera uma consulta do resumo: a ponte segura até 20 s, o resto é folga da rede */
export const SUMMARY_WAIT_MS = 26_000
