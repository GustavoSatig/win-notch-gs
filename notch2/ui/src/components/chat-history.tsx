import { useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import type { ChatListItem } from '../lib/chat'

interface ChatHistoryProps {
  list: ChatListItem[]
  /** conversa aberta (marcada na lista) */
  currentId: string | null
  /** com resposta rodando não dá para trocar de conversa */
  busy: boolean
  onOpen: (id: string) => void
  onDelete: (id: string) => void
  onNew: () => void
  onClose: () => void
}

const pad = (n: number) => String(n).padStart(2, '0')

/** "14:05" se for hoje, "08/12" se for de outro dia */
function when(ms: number, now = new Date()): string {
  const d = new Date(ms)
  const today = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  return today ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
}

// Histórico por cima das mensagens: abrir, apagar (com confirmação) e "Nova"
export function ChatHistory({ list, currentId, busy, onOpen, onDelete, onNew, onClose }: ChatHistoryProps) {
  const [confirm, setConfirm] = useState<string | null>(null)

  return (
    <div className="absolute inset-0 z-10 flex flex-col gap-1.5 rounded-[inherit] bg-[color:var(--bg-mid,#0d0d12)] px-3 py-2.5">
      <div className="flex shrink-0 items-center gap-1.5">
        <span className="text-[12px] font-semibold text-white/80">Histórico</span>
        <span className="text-[11px] text-white/35 tabular-nums">{list.length}/30</span>
        <span className="flex-1" />
        <button
          type="button"
          disabled={busy}
          onClick={onNew}
          className="flex h-6 items-center gap-1 rounded-full bg-white/[0.09] px-2.5 text-[11px] font-medium text-white/80 transition enabled:hover:bg-white/[0.16] disabled:opacity-35"
        >
          <Plus size={12} />
          Nova
        </button>
        <button type="button" aria-label="Fechar o histórico" title="Fechar" onClick={onClose} className="grid size-6 place-items-center rounded-full text-white/50 transition hover:bg-white/10 hover:text-white">
          <X size={13} />
        </button>
      </div>
      <div className="notch-scroll flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {list.length === 0 && <p className="px-1 py-3 text-center text-[11.5px] text-white/40">Nenhuma conversa guardada</p>}
        {list.map((item) => (
          <div key={item.id} className={`group flex h-8 shrink-0 items-center gap-2 rounded-lg px-2 transition hover:bg-white/[0.06] ${item.id === currentId ? 'bg-white/[0.08]' : ''}`}>
            {confirm === item.id ? (
              <>
                <span className="min-w-0 flex-1 truncate text-[11.5px] text-rose-200/90">Apagar “{item.title || 'Sem título'}”?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(item.id)
                    setConfirm(null)
                  }}
                  className="h-5 rounded-full bg-rose-400/25 px-2 text-[11px] font-medium text-rose-100 transition hover:bg-rose-400/40"
                >
                  Apagar
                </button>
                <button type="button" onClick={() => setConfirm(null)} className="h-5 rounded-full bg-white/[0.08] px-2 text-[11px] font-medium text-white/70 transition hover:bg-white/[0.16]">
                  Não
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy && item.id !== currentId}
                  onClick={() => onOpen(item.id)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left disabled:opacity-40"
                >
                  <span className="min-w-0 flex-1 truncate text-[12px] text-white/85">{item.title || 'Sem título'}</span>
                  <span className="shrink-0 text-[10.5px] text-white/35 tabular-nums">
                    {item.count} · {when(item.updatedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Apagar a conversa"
                  title="Apagar"
                  disabled={busy && item.id === currentId}
                  onClick={() => setConfirm(item.id)}
                  className="grid size-6 shrink-0 place-items-center rounded-full text-white/25 transition group-hover:text-white/50 hover:bg-white/10 hover:text-rose-200 disabled:hidden"
                >
                  <Trash2 size={12} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
