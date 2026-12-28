// Notas rápidas (partes puras: limites, comando da busca, título, hora, ordem e validação da lista). Plano: docs/planos/notas-rapidas.md
// O texto de uma nota nunca vai para log, localStorage, Avisos nem celular: aqui não há nada disso. O store fica em notes-store.ts
import { argsAfter } from './reminders'

/** Notas no máximo, e caracteres por nota (o host usa os mesmos números: host/notes.ps1) */
export const NOTES_MAX = 100
export const NOTE_TEXT_MAX = 3000
/** O contador de caracteres aparece a partir daqui */
export const NOTE_COUNT_FROM = 2700

/** Uma nota como o host entrega: horas em milissegundos Unix */
export interface NoteItem {
  id: string
  text: string
  created: number
  updated: number
}

/** Por que o host recusou */
export type NoteFailure = 'full' | 'long' | 'empty' | 'invalid' | 'io'

const NOTE_ID = /^[0-9a-f]{16}$/

/** Id novo: 16 hexadecimais minúsculos. `fill` troca o sorteio (testes) */
export function newNoteId(fill: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes) => void crypto.getRandomValues(bytes)): string {
  const bytes = new Uint8Array(8)
  fill(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export const isNoteId = (value: unknown): value is string => typeof value === 'string' && NOTE_ID.test(value)

/** O texto está em branco (vazio ou só espaços e quebras)? Nota assim não é gravada */
export const isBlank = (text: string): boolean => text.trim().length === 0

/** Reconhece o começo "nota" ou "anotar" do que foi digitado depois do ">" e devolve o resto (pode ser ""); outro começo, null. "notas" e "notavel" não casam */
export const noteArgs = (commandText: string): string | null => argsAfter(commandText, /^\s*(nota|anotar)(?=\s|$)/)

/** O que a linha da busca mostra para o que foi digitado depois de "nota": a dica, ou o texto a guardar (aparado só nas pontas, para mostrar; o que vai é o texto inteiro) */
export function noteRowText(args: string): { kind: 'hint' } | { kind: 'note'; text: string; tooLong: boolean } {
  const text = args.trim()
  if (!text) return { kind: 'hint' }
  return { kind: 'note', text, tooLong: text.length > NOTE_TEXT_MAX }
}

const TITLE_MAX = 80

/** Primeira linha com texto, sem espaços repetidos; é o título da nota na lista */
export function noteTitle(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? ''
  const title = line.trim().replace(/\s+/g, ' ')
  return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1)}…` : title
}

const startOfDay = (ms: number): number => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Hora na lista: "14:32" hoje, "ontem", "12/12" antes (e para o que vem do futuro) */
export function noteTimeLabel(updated: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(updated)) / 86_400_000)
  if (days === 0) return new Date(updated).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'ontem'
  const d = new Date(updated)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Mais recente primeiro; empate pela criação e depois pelo id, para a ordem não tremer */
export function sortNotes<T extends { id: string; updated: number; created: number }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => b.updated - a.updated || b.created - a.created || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

const finite = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

/** Valida a lista que veio do host: item sem id válido ou sem texto sai, id repetido fica o primeiro. Ordem: a de `sortNotes` */
export function parseNotes(raw: unknown): NoteItem[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const items: NoteItem[] = []
  for (const entry of raw as unknown[]) {
    const n = entry as Partial<NoteItem> | null
    if (typeof n !== 'object' || n === null || !isNoteId(n.id) || seen.has(n.id) || typeof n.text !== 'string' || isBlank(n.text)) continue
    seen.add(n.id)
    items.push({ id: n.id, text: n.text, created: finite(n.created), updated: finite(n.updated) })
  }
  return sortNotes(items)
}

/** Texto do motivo, na linha da busca */
export function failureText(reason: NoteFailure | ''): string {
  if (reason === 'full') return `Já são ${NOTES_MAX} notas: apague alguma em Notas`
  if (reason === 'long') return `Passou de ${NOTE_TEXT_MAX} caracteres`
  return 'Não deu para guardar. Tente de novo'
}

/** O que o rodapé da tela Notas diz de cada estado da nota aberta; '' = nada */
export type NoteStatus = 'idle' | 'saving' | 'saved' | 'retrying' | 'failed' | 'empty' | 'full' | 'long' | 'deleting' | 'deleteFailed'

export function statusText(status: NoteStatus): string {
  switch (status) {
    case 'saving':
      return 'Salvando…'
    case 'saved':
      return 'Salvo'
    case 'retrying':
      return 'Não salvou. Tentando de novo…'
    case 'failed':
      return 'Não deu para salvar. Copie o texto para não perder.'
    case 'empty':
      return 'Vazia não é salva. Use a lixeira para apagar.'
    case 'full':
      return `Já são ${NOTES_MAX}: apague alguma`
    case 'long':
      return `Passou de ${NOTE_TEXT_MAX} caracteres`
    case 'deleting':
      return 'Apagando…'
    case 'deleteFailed':
      return 'Não deu para apagar. Tente de novo.'
    default:
      return ''
  }
}

/** Estados que pedem atenção (o texto do rodapé fica em destaque) */
export const isProblem = (status: NoteStatus): boolean => status === 'retrying' || status === 'failed' || status === 'full' || status === 'long' || status === 'deleteFailed'
