import { useEffect, useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { containerLabel, markButtonLabel, markOptions, phaseLabel, statusLabel, whereLabel, type WorkContainer, type WorkItem, type WorkMark, type WorkPhase } from '../lib/work'

const CONFIRM_MS = 4000 // o botão de status fica em "Confirmar?" por 4 s

const PHASE_COLOR: Record<WorkPhase, string> = { running: '#FBBF24', ok: '#4ADE80', failed: '#F87171', error: '#F87171', none: '#A1A1AA' }
const CONTAINER_COLOR: Record<WorkContainer, string> = { up: '#4ADE80', down: '#A1A1AA', offNetwork: '#FBBF24', none: '#A1A1AA' }

interface WorkRowProps {
  item: WorkItem
  canMark: boolean
  /** alguma ação de status rodando: os botões de status de todas as linhas ficam desativados */
  busy: boolean
  onOpen: (url: string) => void
  onCopy: (url: string) => void
  onMark: (status: WorkMark) => void
}

// Ticket: id e onde ele está à esquerda, chips da fase e do container no meio, links, copiar e status à direita
export function WorkRow({ item, canMark, busy, onOpen, onCopy, onMark }: WorkRowProps) {
  const marks = markOptions(item, canMark)
  const where = whereLabel(item)
  const detail = [where, item.status ? statusLabel(item.status) : ''].filter(Boolean).join(' · ')
  const phaseText = item.phaseText || phaseLabel(item.phase)
  return (
    <div className="flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-1.5 transition hover:bg-white/[0.04]">
      <span className="w-[168px] min-w-0 shrink-0">
        <span className="block truncate text-[12.5px] font-semibold text-white/90" title={item.title ? `${item.id} · ${item.title}` : item.id}>
          {item.id}
          {item.title && <span className="font-normal text-white/50"> · {item.title}</span>}
        </span>
        <span className="block truncate text-[10.5px] text-white/40" title={item.error ? 'A última consulta falhou: os dados são os de antes' : detail}>
          {item.error ? 'última consulta falhou' : detail}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-1.5">
        <Chip color={PHASE_COLOR[item.phase]} title={`${phaseLabel(item.phase)}${item.phaseText ? `: ${item.phaseText}` : ''}`} grow>
          {phaseText}
        </Chip>
        {item.container !== 'none' && (
          <Chip color={CONTAINER_COLOR[item.container]} title={`Container ${containerLabel(item.container)}`}>
            {containerLabel(item.container)}
          </Chip>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {item.links.map((link) => (
          <SmallButton key={`${link.label}:${link.url}`} title={`Abrir ${link.label} no navegador`} onClick={() => onOpen(link.url)}>
            <span className="max-w-[96px] truncate">{link.label}</span> ↗
          </SmallButton>
        ))}
        {item.links.length > 0 && (
          <SmallButton title={`Copiar o link ${item.links[0].label}`} onClick={() => onCopy(item.links[0].url)}>
            <Copy size={11} />
          </SmallButton>
        )}
        {marks.map((m) => (
          <MarkButton key={m} mark={m} disabled={busy} onConfirm={() => onMark(m)} />
        ))}
      </span>
    </div>
  )
}

function Chip({ color, title, grow, children }: { color: string; title: string; grow?: boolean; children: ReactNode }) {
  return (
    <span
      className={`flex h-[19px] min-w-0 items-center gap-1 rounded-full px-2 text-[10.5px] font-semibold ${grow ? 'max-w-[220px]' : 'shrink-0'}`}
      style={{ background: `${color}22`, color }}
      title={title}
    >
      <span className="size-[5px] shrink-0 rounded-full" style={{ background: color }} />
      <span className="truncate">{children}</span>
    </span>
  )
}

function SmallButton({ title, onClick, disabled, className, children }: { title: string; onClick: () => void; disabled?: boolean; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold transition disabled:cursor-default disabled:opacity-35 ${
        className ?? 'bg-white/[0.06] text-white/65 hover:bg-white/[0.12] hover:text-white disabled:hover:bg-white/[0.06]'
      }`}
    >
      {children}
    </button>
  )
}

// Status em dois cliques: o primeiro vira "Confirmar?" (âmbar) por 4 s, o segundo manda
function MarkButton({ mark, disabled, onConfirm }: { mark: WorkMark; disabled: boolean; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS)
    return () => window.clearTimeout(timer)
  }, [confirming])
  const asking = confirming && !disabled // com outra ação rodando, volta ao rótulo normal
  return (
    <SmallButton
      title={asking ? `Clique de novo para marcar ${markButtonLabel(mark)}` : `Marcar ${statusLabel(mark)}`}
      disabled={disabled}
      onClick={() => {
        if (!asking) return setConfirming(true)
        setConfirming(false)
        onConfirm()
      }}
      className={asking ? 'bg-amber-300/20 text-amber-200 hover:bg-amber-300/30' : undefined}
    >
      {asking ? 'Confirmar?' : markButtonLabel(mark)}
    </SmallButton>
  )
}
