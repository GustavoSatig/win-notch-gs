import { FILE_MAX, sizeText } from '../lib/phone-transfer'

// Arquivo do PC no celular: funções puras, sem DOM nem rede (rodam no node --test: tools/testes/envio-arquivo.test.mjs).
// O arquivo passa só pela memória da página até virar o download do navegador: nada de localStorage, IndexedDB, cache nem log.
// Contrato: CONTRATOS.md §9 (rotas /api/outbox)

/** O que a ponte diz do arquivo que o PC deixou para baixar: nome limpo, tamanho e prazo; nunca o caminho */
export interface OutboxFile {
  id: string
  name: string
  size: number
  expiresAt: string
}

/** GET /api/outbox -> até 3 arquivos; o que vier fora do formato é descartado */
export function parseOutbox(json: unknown): OutboxFile[] {
  const list = json && typeof json === 'object' ? (json as { items?: unknown }).items : null
  const out: OutboxFile[] = []
  for (const item of Array.isArray(list) ? list : []) {
    if (!item || typeof item !== 'object' || out.length >= 3) continue
    const r = item as Record<string, unknown>
    const size = typeof r.size === 'number' && Number.isFinite(r.size) ? Math.round(r.size) : -1
    if (typeof r.id !== 'string' || !/^[0-9a-f]{32}$/.test(r.id) || typeof r.name !== 'string' || r.name === '' || size < 0 || size > FILE_MAX) continue
    out.push({ id: r.id, name: r.name.slice(0, 120), size, expiresAt: typeof r.expiresAt === 'string' ? r.expiresAt.slice(0, 40) : '' })
  }
  return out
}

/** Quem ainda não foi descartado nesta página (o "Descartar" só esconde o aviso: o link continua valendo no PC até vencer) */
export function visibleFiles(items: readonly OutboxFile[], dismissed: ReadonlySet<string>): OutboxFile[] {
  return items.filter((f) => !dismissed.has(f.id))
}

/** "relatorio.pdf (1,5 MB)" */
export const fileTitle = (f: Pick<OutboxFile, 'name' | 'size'>): string => `${f.name} (${sizeText(f.size)})`

/** Porcentagem inteira de 0 a 100; sem tamanho total conhecido = null (barra sem número) */
export function progressPercent(received: number, total: number): number | null {
  if (!Number.isFinite(total) || total <= 0) return null
  return Math.max(0, Math.min(100, Math.floor((received / total) * 100)))
}

export type DownloadErrorKind = 'network' | 'revoked' | 'owner' | 'busy' | 'changed' | 'gone' | 'game' | 'closed' | 'rate' | 'memory' | 'server'

export const DOWNLOAD_ERROR_TEXT: Record<DownloadErrorKind, string> = {
  network: 'A conexão caiu. Toque em Baixar de novo (o link vale 10 minutos).',
  revoked: 'Conecte de novo pelo QR do notch (Ajustes › Celular).',
  owner: 'Esta conta do Tailscale não é a dona deste PC.',
  busy: 'Outro celular já está baixando este arquivo.',
  changed: 'O arquivo mudou no PC depois de mandado. Mande de novo.',
  gone: 'O link venceu, foi baixado ou cancelado no PC.',
  game: 'O PC está no Modo Jogo. Tente quando sair do jogo.',
  closed: 'O notch está fechado no PC. Abra o notch e tente de novo.',
  rate: 'Muitas tentativas seguidas. Espere um minuto e tente de novo.',
  memory: 'O celular não tem memória para guardar o arquivo. Libere espaço e tente de novo.',
  server: 'O notch respondeu com erro. Tente de novo.',
}

/** Status HTTP + erro do corpo -> motivo em palavras (GET /api/outbox/<id>) */
export function downloadErrorKind(status: number, error: unknown): DownloadErrorKind {
  if (status === 0) return 'network'
  if (status === 401) return 'revoked'
  if (status === 403) return 'owner'
  if (status === 410) return 'gone'
  if (status === 429) return 'rate'
  if (status === 409) return error === 'ocupado' ? 'busy' : error === 'mudou' ? 'changed' : error === 'jogo' ? 'game' : error === 'fechado' ? 'closed' : 'gone'
  return 'server'
}

/** Quanto a mensagem "Baixado" fica na tela */
export const DOWNLOADED_MS = 6000
export const downloadedText = (name: string): string => `Baixado: ${name}. Procure na pasta Downloads do celular.`
