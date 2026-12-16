// Abas do painel aberto (no máximo 6, na ordem da barra): Agora (Claude, mídia e o cartão "Hoje"; os Agentes são uma tela dentro dela) | Fila (prompts para depois) | Trabalho (tickets, builds e containers) | Controle (controles e sistema; id interno `device`) | Apps (busca, fixados, janelas) | Chat (conversa com o contexto do dia)
export type Tab = 'now' | 'chat' | 'work' | 'queue' | 'device' | 'apps'
// Módulo que liga cada aba (Agora e Controle não dependem de módulo)
export const TAB_MODULE = { chat: 'chat', work: 'work', queue: 'queue', apps: 'apps' } as const
export const TABS: { id: Tab; label: string }[] = [
  { id: 'now', label: 'Agora' },
  { id: 'queue', label: 'Fila' },
  { id: 'work', label: 'Trabalho' },
  { id: 'device', label: 'Controle' },
  { id: 'apps', label: 'Apps' },
  { id: 'chat', label: 'Chat' },
]

/**
 * Abas que a barra mostra: Agora e Controle sempre; Trabalho só com a config da máquina (e o módulo); Chat, Fila e Apps só com o módulo ligado.
 * A barra nunca depende de subagente: ela não pula quando um começa ou termina
 */
export function visibleTabs({ active, workConfigured }: { active: Record<'chat' | 'work' | 'queue' | 'apps', boolean>; workConfigured: boolean }): { id: Tab; label: string }[] {
  return TABS.filter((t) => {
    if (t.id === 'now' || t.id === 'device') return true
    if (t.id === 'work' && !workConfigured) return false
    return active[TAB_MODULE[t.id]]
  })
}
