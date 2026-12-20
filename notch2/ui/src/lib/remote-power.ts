// Contagem de energia antes de suspender, reiniciar, desligar ou sair: a pedida pelo celular (15 s) e a pedida pelo próprio notch (10 s).
// Funções puras (sem React nem host): rodam também no node --test (tools/testes/remote-power.test.mjs)

/** O que o host conta (os mesmos nomes do host e da ponte) */
export type RemotePowerAction = 'sleep' | 'restart' | 'shutdown' | 'signout'

/** O que o menu do notch pede ao host (powerAsk): suspender e hibernar não têm contagem */
export type PowerAskAction = 'restart' | 'shutdown' | 'signout'

/** Quem pediu: o celular (15 s, sem "Agora") ou o menu do próprio notch (10 s, com "Agora") */
export type RemotePowerOrigin = 'celular' | 'notch'

/** Contagem em andamento: a ação, o fim dela (ms desde 1970, UTC; relógio do próprio PC) e quem pediu */
export interface RemotePowerCountdown {
  action: RemotePowerAction
  until: number
  origin: RemotePowerOrigin
}

/** Duração da contagem do celular no host (REMOTE_POWER_S) */
export const REMOTE_POWER_SECONDS = 15
/** Duração da contagem pedida pelo notch no host (LOCAL_POWER_S) */
export const LOCAL_POWER_SECONDS = 10

/** O teto do que o cartão mostra, pela origem */
export function powerCountdownMax(origin: RemotePowerOrigin): number {
  return origin === 'notch' ? LOCAL_POWER_SECONDS : REMOTE_POWER_SECONDS
}

const ACTIONS: readonly RemotePowerAction[] = ['sleep', 'restart', 'shutdown', 'signout']

/** Texto do host -> contagem; ação desconhecida, `until` que não é número finito ou ação nula = null (sem cartão). Sem `origin` (host antigo) vale celular */
export function parseRemotePower(message: { action?: unknown; until?: unknown; origin?: unknown }): RemotePowerCountdown | null {
  const action = ACTIONS.find((a) => a === message.action)
  if (!action || typeof message.until !== 'number' || !Number.isFinite(message.until)) return null
  return { action, until: message.until, origin: message.origin === 'notch' ? 'notch' : 'celular' }
}

/** Segundos que faltam, arredondados para cima (0,2 s ainda é "1 s") e presos entre 0 e `max` (15 do celular, 10 do notch): relógio estranho nunca mostra "999 s" */
export function remainingSeconds(until: number, now: number, max: number = REMOTE_POWER_SECONDS): number {
  const s = Math.ceil((until - now) / 1000)
  return Math.min(max, Math.max(0, Number.isFinite(s) ? s : 0))
}

const VERBS: Record<RemotePowerAction, string> = { sleep: 'Suspendendo', restart: 'Reiniciando', shutdown: 'Desligando', signout: 'Saindo da conta' }

/** "Desligando em 12 s" */
export function remotePowerTitle(action: RemotePowerAction, seconds: number): string {
  return `${VERBS[action]} em ${seconds} s`
}

/** Linha de baixo do cartão do celular */
export const REMOTE_POWER_SUBTITLE = 'pedido pelo celular'

/** Linha de baixo do cartão: do celular, "pedido pelo celular"; do notch, o aviso de salvar (em Sair, que os apps vão fechar) */
export function remotePowerSubtitle(origin: RemotePowerOrigin, action: RemotePowerAction): string {
  if (origin === 'celular') return REMOTE_POWER_SUBTITLE
  return action === 'signout' ? 'Os apps abertos vão fechar' : 'Salve o que estiver aberto'
}
