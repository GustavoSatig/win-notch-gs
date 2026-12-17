import type { ReactNode } from 'react'
import { ChevronLeft, ListOrdered, Workflow } from 'lucide-react'

// Telas do notch espelhado que abrem por cima dos cartões da aba Agora (Fila e Agentes): "‹ Agora" no topo e a mesma tela do notch do PC embaixo.
// Contrato: docs/planos/celular-notch-inteiro-parte3.md

/** O que a aba Agora mostra: os cartões ou uma das telas */
export type AgoraView = 'cards' | 'queue' | 'agents'

interface ViewButtonsProps {
  /** módulos Fila e Claude ligados no PC */
  queue: boolean
  /** itens na fila */
  queueCount: number
  /** módulo Agentes ligado no PC */
  agents: boolean
  /** subagentes no total e quantos rodando agora (null = nenhum registrado) */
  agentsSummary: { total: number; running: number } | null
  onOpen: (view: 'queue' | 'agents') => void
}

/** Fileira de dois botões de cartão inteiro embaixo do cartão do Claude; some o que o módulo desligado esconde */
export function ViewButtons({ queue, queueCount, agents, agentsSummary, onOpen }: ViewButtonsProps) {
  if (!queue && !agents) return null
  const running = agentsSummary?.running ?? 0
  const total = agentsSummary?.total ?? 0
  return (
    <div className="flex gap-3">
      {queue && (
        <button type="button" onClick={() => onOpen('queue')} className="card flex min-w-0 flex-1 items-center gap-2.5 text-left transition hover:bg-white/[0.05]">
          <ListOrdered size={16} className="shrink-0 text-sky-300" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-white">Fila{queueCount ? ` · ${queueCount}` : ''}</span>
            <span className="block truncate text-[11px] text-white/40">Prompts para depois</span>
          </span>
        </button>
      )}
      {agents && (
        <button type="button" onClick={() => onOpen('agents')} className="card flex min-w-0 flex-1 items-center gap-2.5 text-left transition hover:bg-white/[0.05]">
          <Workflow size={16} className={`shrink-0 ${running ? 'text-violet-300' : 'text-white/45'}`} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-white">Agentes</span>
            <span className={`block truncate text-[11px] ${running ? 'text-violet-300' : 'text-white/40'}`}>{running ? `${running} rodando` : total ? 'Nenhum rodando' : 'Nenhum agora'}</span>
          </span>
        </button>
      )}
    </div>
  )
}

/** Moldura da tela: altura fixa como a da aba Controle (a lista rola por dentro) e o voltar para a Agora */
export function RemoteScreen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="notch-remote flex h-[calc(100dvh-13rem)] min-h-96 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="flex h-8 items-center gap-0.5 rounded-full pr-3 pl-1 text-[13px] font-semibold text-white/80 transition hover:bg-white/10 hover:text-white focus-visible:ring-1 focus-visible:ring-white/40 focus-visible:outline-none"
        >
          <ChevronLeft size={16} />
          Agora
        </button>
        <span className="text-[13px] font-semibold text-white/45">{title}</span>
      </div>
      {children}
    </div>
  )
}
