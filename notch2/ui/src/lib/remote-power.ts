// Energia pedida pelo celular: a contagem de 15 s que o host faz antes de suspender, reiniciar, desligar ou sair.
// Funções puras (sem React nem host): rodam também no node --test (tools/testes/remote-power.test.mjs)

/** O que o celular pediu (os mesmos nomes do host e da ponte) */
export type RemotePowerAction = 'sleep' | 'restart' | 'shutdown' | 'signout'

/** Contagem em andamento: a ação e o fim dela (ms desde 1970, UTC; relógio do próprio PC) */
export interface RemotePowerCountdown {
  action: RemotePowerAction
  until: number
}

/** Duração da contagem no host (REMOTE_POWER_S): o teto do que o cartão mostra */
export const REMOTE_POWER_SECONDS = 15

const ACTIONS: readonly RemotePowerAction[] = ['sleep', 'restart', 'shutdown', 'signout']

/** Texto do host -> contagem; ação desconhecida, `until` que não é número finito ou ação nula = null (sem cartão) */
export function parseRemotePower(message: { action?: unknown; until?: unknown }): RemotePowerCountdown | null {
  const action = ACTIONS.find((a) => a === message.action)
  if (!action || typeof message.until !== 'number' || !Number.isFinite(message.until)) return null
  return { action, until: message.until }
}

/** Segundos que faltam, arredondados para cima (0,2 s ainda é "1 s") e presos entre 0 e 15: relógio estranho nunca mostra "999 s" */
export function remainingSeconds(until: number, now: number): number {
  const s = Math.ceil((until - now) / 1000)
  return Math.min(REMOTE_POWER_SECONDS, Math.max(0, Number.isFinite(s) ? s : 0))
}

const VERBS: Record<RemotePowerAction, string> = { sleep: 'Suspendendo', restart: 'Reiniciando', shutdown: 'Desligando', signout: 'Saindo da conta' }

/** "Desligando em 12 s" */
export function remotePowerTitle(action: RemotePowerAction, seconds: number): string {
  return `${VERBS[action]} em ${seconds} s`
}

/** Linha de baixo do cartão */
export const REMOTE_POWER_SUBTITLE = 'pedido pelo celular'
