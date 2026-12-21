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

/** Quanto o app espera uma consulta do resumo: a ponte segura até 20 s, o resto é folga da rede */
export const SUMMARY_WAIT_MS = 26_000
