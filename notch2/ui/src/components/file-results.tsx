import { CornerDownLeft, File, FileArchive, FileCode, FileSearch, FileText, Film, Folder, FolderSearch, Image, Music, type LucideIcon } from 'lucide-react'
import { opensAsReveal, relativeDate, type FileItem, type FileKind } from '../lib/file-search'
import type { FilePhase } from '../hooks/use-file-search'

// Peças da lista da busca de arquivos (prefixo "/" da aba Apps): linha de arquivo, linha de sugestão e a linha de estado.
// Quem decide a lista e o que Enter faz é o apps-tab.tsx; o ícone por tipo e a data relativa ficam aqui.

const KIND_ICONS: Record<FileKind, LucideIcon> = {
  folder: Folder,
  document: FileText,
  picture: Image,
  music: Music,
  video: Film,
  code: FileCode,
  archive: FileArchive,
  other: File,
}

// Quadradinho do ícone (do tamanho do ícone dos apps, para a lista alinhar)
function Tile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-[22px] shrink-0 place-items-center rounded-md bg-white/[0.08] text-white/65">
      <Icon size={13} />
    </span>
  )
}

interface FileRowProps {
  file: FileItem
  /** ms de época de quando o resultado chegou: as datas relativas contam a partir daí */
  now: number
  active: boolean
  /** a lista é do texto anterior: esmaecida e sem abrir nada */
  stale: boolean
  onHover: () => void
  onOpen: () => void
  onReveal: () => void
}

/** Uma linha de arquivo: ícone do tipo, nome, pasta (some se não couber), data relativa e o botão "Mostrar na pasta" (Ctrl+Enter) */
export function FileRow({ file, now, active, stale, onHover, onOpen, onReveal }: FileRowProps) {
  const revealOnly = opensAsReveal(file.name) // programa ou script: Enter só mostra na pasta
  const full = file.folder ? `${file.folder}\\${file.name}` : file.name
  return (
    <div onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''} ${stale ? 'opacity-45' : ''}`}>
      <button
        type="button"
        disabled={stale}
        onClick={revealOnly ? onReveal : onOpen}
        title={revealOnly ? `${full}\nProgramas e scripts só são mostrados na pasta` : full}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left disabled:cursor-default"
      >
        <Tile icon={KIND_ICONS[file.kind]} />
        <span className="min-w-0 shrink-[1] truncate text-[12.5px] font-medium text-white/90">{file.name}</span>
        <span className="min-w-0 shrink-[4] flex-1 truncate text-[11px] text-white/35">{file.folder}</span>
        {file.modified !== null && <span className="shrink-0 text-[11px] text-white/35 tabular-nums">{relativeDate(file.modified, now)}</span>}
        {active && !stale && (revealOnly ? <FolderSearch size={12} className="shrink-0 text-white/35" /> : <CornerDownLeft size={12} className="shrink-0 text-white/35" />)}
      </button>
      <button
        type="button"
        disabled={stale}
        onClick={onReveal}
        title="Mostrar na pasta (Ctrl+Enter)"
        className="grid size-6 shrink-0 place-items-center rounded-full text-white/35 transition enabled:hover:bg-white/10 enabled:hover:text-white"
      >
        <FolderSearch size={12.5} />
      </button>
    </div>
  )
}

/** Última linha da busca sem prefixo: Enter troca o campo para "/texto". O texto só vai ao host depois disso */
export function FilesSuggestRow({ text, active, onHover, onRun }: { text: string; active: boolean; onHover: () => void; onRun: () => void }) {
  return (
    <div data-files-suggest onMouseEnter={onHover} className={`flex items-center gap-1 rounded-xl pr-1 transition ${active ? 'bg-white/[0.09]' : ''}`}>
      <button type="button" onClick={onRun} title="Procurar nos arquivos do Windows (prefixo /)" className="flex min-w-0 flex-1 items-center gap-2.5 px-1.5 py-[5px] text-left">
        <Tile icon={FileSearch} />
        <span className="min-w-0 truncate text-[12.5px] font-medium text-white/90">Procurar “{text}” nos arquivos</span>
        <span className="shrink-0 text-[11px] text-white/35">/</span>
        {active && <CornerDownLeft size={12} className="ml-auto shrink-0 text-white/35" />}
      </button>
    </div>
  )
}

const STATUS_TEXT: Record<FilePhase, string> = {
  idle: 'Digite o nome de um arquivo ou pasta.',
  short: 'Digite pelo menos 2 letras.',
  waiting: 'Procurando…',
  searching: 'Procurando…',
  ok: '',
  empty: 'Nenhum arquivo ou pasta com esse nome nas pastas que o Windows indexa.',
  unavailable: 'A busca do Windows está desligada (serviço Windows Search).',
  error: 'Não deu para buscar agora.',
}

/** A linha que ocupa o lugar da lista quando não há arquivo para mostrar */
export function FileStatus({ phase }: { phase: FilePhase }) {
  const bad = phase === 'unavailable' || phase === 'error'
  return (
    <p aria-live="polite" className={`px-1.5 py-1 text-[11.5px] ${bad ? 'text-amber-200/80' : 'text-white/40'}`}>
      {STATUS_TEXT[phase]}
    </p>
  )
}
