// Busca de arquivos: prefixo "/" na busca da aba Apps. Tipos da resposta do host, regras do texto (iguais às do host) e a data relativa.
// O texto depois da "/" vai ao host (e só dele à consulta local no índice do Windows): nunca para log, arquivo ou outro lugar.

export type FileKind = 'folder' | 'document' | 'picture' | 'music' | 'video' | 'code' | 'archive' | 'other'
export type FileSearchState = 'ok' | 'empty' | 'unavailable' | 'error'

/** Uma linha do resultado: `id` só vale para o último resultado (o host guarda id → caminho; o caminho nunca vem) */
export interface FileItem {
  id: string
  name: string
  /** pasta onde está, com "~" no lugar da pasta do usuário */
  folder: string
  kind: FileKind
  /** modificação em ms de época; null = o índice não tem a data */
  modified: number | null
}

export interface FileResults {
  seq: number
  state: FileSearchState
  items: FileItem[]
}

/** letras e números somados que a consulta precisa ter (o host confere de novo) */
export const FILE_SEARCH_MIN_CHARS = 2
/** espera depois da última tecla antes de perguntar ao host */
export const FILE_SEARCH_DEBOUNCE_MS = 200
/** o host aceita até 80 caracteres (sem a barra) */
export const FILE_SEARCH_MAX_TEXT = 80
/** sem resposta do host em tanto tempo: "não deu para buscar" */
export const FILE_SEARCH_TIMEOUT_MS = 8000
export const FILE_RESULTS_MAX = 12

const KINDS: ReadonlySet<string> = new Set<FileKind>(['folder', 'document', 'picture', 'music', 'video', 'code', 'archive', 'other'])
const STATES: ReadonlySet<string> = new Set<FileSearchState>(['ok', 'empty', 'unavailable', 'error'])

/** Quantas letras e números tem o texto (é o que o host usa para buscar: o resto só separa palavras) */
export function fileSearchChars(text: string): number {
  return (text.match(/[\p{L}\p{N}]/gu) ?? []).length
}

/** O texto que vai ao host: sem espaço nas pontas e até 80 caracteres */
export function fileSearchText(text: string): string {
  return text.trim().slice(0, FILE_SEARCH_MAX_TEXT)
}

/** O resultado de um texto ainda serve (esmaecido) enquanto o novo não chega? Só quando um texto continua o outro (digitando ou apagando) */
export function fileTextsRelated(previous: string, current: string): boolean {
  const a = previous.toLowerCase()
  const b = current.toLowerCase()
  return a.length > 0 && b.length > 0 && (a.startsWith(b) || b.startsWith(a))
}

// Programas e scripts: o Enter nunca roda o que veio do índice, só mostra na pasta. A mesma lista do host (file-search.cs, RunnableExt); o teste confere as duas
export const OPENS_AS_REVEAL_EXT = ['.exe', '.msi', '.lnk', '.bat', '.cmd', '.ps1', '.vbs', '.js', '.wsf', '.hta', '.reg', '.scr', '.com', '.vbe', '.jse', '.wsh', '.pif', '.cpl', '.jar', '.msp', '.url'] as const

/** Esse nome é programa ou script (o Enter só mostra na pasta)? O Windows ignora ponto e espaço no fim do nome */
export function opensAsReveal(name: string): boolean {
  const trimmed = name.replace(/[. ]+$/, '')
  const dot = trimmed.lastIndexOf('.')
  if (dot < 0) return false
  return (OPENS_AS_REVEAL_EXT as readonly string[]).includes(trimmed.slice(dot).toLowerCase())
}

/** Confere a resposta do host: seq número, estado conhecido e até 12 itens com texto; o que não bate é descartado */
export function parseFileResults(raw: unknown): FileResults | null {
  if (!raw || typeof raw !== 'object') return null
  const m = raw as { seq?: unknown; state?: unknown; items?: unknown }
  if (typeof m.seq !== 'number' || !Number.isFinite(m.seq) || typeof m.state !== 'string' || !STATES.has(m.state)) return null
  const items: FileItem[] = []
  if (Array.isArray(m.items)) {
    for (const entry of m.items) {
      if (items.length >= FILE_RESULTS_MAX) break
      if (!entry || typeof entry !== 'object') continue
      const e = entry as Record<string, unknown>
      if (typeof e.id !== 'string' || !e.id || typeof e.name !== 'string' || !e.name) continue
      items.push({
        id: e.id,
        name: e.name,
        folder: typeof e.folder === 'string' ? e.folder : '',
        kind: typeof e.kind === 'string' && KINDS.has(e.kind) ? (e.kind as FileKind) : 'other',
        modified: typeof e.modified === 'number' && Number.isFinite(e.modified) && e.modified > 0 ? e.modified : null,
      })
    }
  }
  return { seq: m.seq, state: m.state as FileSearchState, items }
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MINUTE = 60_000
const HOUR = 3_600_000
const DAY = 86_400_000

const dayStart = (ms: number) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Data curta e relativa: "agora", "há 5 min", "há 3 h", "ontem", "há 4 dias", "12 nov", "12 nov 2025". `now` em ms de época */
export function relativeDate(ms: number, now: number): string {
  const diff = now - ms
  if (diff < MINUTE && diff > -DAY) return 'agora'
  if (diff >= 0 && diff < HOUR) return `há ${Math.floor(diff / MINUTE)} min`
  const days = Math.round((dayStart(now) - dayStart(ms)) / DAY)
  if (days === 0) return `há ${Math.max(1, Math.floor(diff / HOUR))} h`
  if (days === 1) return 'ontem'
  if (days > 1 && days < 7) return `há ${days} dias`
  const d = new Date(ms)
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  return d.getFullYear() === new Date(now).getFullYear() ? base : `${base} ${d.getFullYear()}`
}
