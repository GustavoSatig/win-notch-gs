// Abas do painel aberto: Agora (Claude, mídia, relógio) | Chat (conversa com o contexto do dia) | Trabalho (tickets, builds e containers) | Fila (prompts para depois) | Note (controles e sistema) | Apps (busca, fixados, janelas) | Agentes (subagentes; só com algum)
export type Tab = 'now' | 'chat' | 'work' | 'queue' | 'device' | 'apps' | 'agents'
// Módulo que liga cada aba (Agora e Note não dependem de módulo)
export const TAB_MODULE = { chat: 'chat', work: 'work', queue: 'queue', apps: 'apps', agents: 'agents' } as const
export const TABS: { id: Tab; label: string }[] = [
  { id: 'now', label: 'Agora' },
  { id: 'chat', label: 'Chat' },
  { id: 'work', label: 'Trabalho' },
  { id: 'queue', label: 'Fila' },
  { id: 'device', label: 'Note' },
  { id: 'apps', label: 'Apps' },
  { id: 'agents', label: 'Agentes' },
]
