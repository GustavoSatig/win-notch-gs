// Atalhos do cartão de permissão do Claude: Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega. Funções puras (só import type): rodam também no node --test (tools/testes/atalho-pedido.test.mjs).
// O host (ask-keys.ps1) só registra a tecla e avisa; quem decide é a interface, que confere de novo o que está na tela (askKeysTarget e acceptAskKey).
import type { PermissionRequest } from './claude'
import { isDesktopAppRequest } from './claude-origin'

/** Qual atalho foi apertado: allow = Ctrl+Alt+Enter (permite), deny = Ctrl+Alt+Backspace (nega) */
export type AskKeyAction = 'allow' | 'deny'

/** Estado que o host manda: off (ajuste desligado) | idle (ligado, sem pedido na tela) | on (registrado) | paused (jogo, tela cheia, anti-cheat, notch carregando) | conflict (outro programa já usa a combinação) */
export type AskKeysState = 'off' | 'idle' | 'on' | 'paused' | 'conflict'

export interface AskKeysHost {
  state: AskKeysState
  reason: string | null
}

/** O cartão precisa ficar parado na tela tanto tempo antes de o Ctrl+Alt+Enter valer: ninguém permite sem ter visto o cartão */
export const ASK_KEYS_SETTLE_MS = 1500

/** Como as teclas aparecem nas dicas dos botões */
export const ASK_KEY_NAMES: Record<AskKeyAction, string> = { allow: 'Ctrl+Alt+Enter', deny: 'Ctrl+Alt+Backspace' }

/** O que o cartão precisa mostrar do pedido para as teclas valerem */
export type AskKeysRequest = Pick<PermissionRequest, 'id' | 'writable' | 'queue' | 'plan' | 'questions' | 'danger' | 'cut'>

export interface AskKeysInput {
  /** capacidade askKeys do host e ajuste ligado */
  on: boolean
  ask: AskKeysRequest | undefined
  /** o cartão de permissão está na tela agora (nem painel aberto, nem coberto por outro aviso) */
  shown: boolean
  /** o texto do pedido está escondido (em chamada): sem teclas, não dá para decidir o que não se vê (lib/quiet.ts › discreet) */
  discreet: boolean
  /** o campo "Diga o motivo" ou a linha do "Sempre" está aberto */
  extraOpen: boolean
  /** o cartão está parado na tela há ASK_KEYS_SETTLE_MS */
  settled: boolean
}

export interface AskKeysTarget {
  id: string
  /** o Permitir também vale (só com o comando inteiro à vista, sem perigo e com o cartão parado); senão só o Negar */
  allow: boolean
}

/**
 * O pedido para o qual o host deve registrar as teclas, ou null (nada registrado).
 * Só o cartão de permissão comum de um hook novo (formato 2): nem fila, nem plano, nem pergunta, nem o pedido lido da janela do Claude Desktop (`desk-`).
 * O Permitir exige `danger === null` (conferido e normal: ausente = não conferido), comando não cortado e o cartão parado
 */
export function askKeysTarget(input: AskKeysInput): AskKeysTarget | null {
  const { ask } = input
  if (!input.on || !ask || !input.shown || input.discreet || input.extraOpen) return null
  if (!ask.writable || ask.queue || ask.plan || ask.questions || isDesktopAppRequest(ask.id)) return null
  return { id: ask.id, allow: input.settled && ask.danger === null && !ask.cut }
}

/**
 * O aperto que o host avisou vale? Confere de novo o que está na tela agora: o mesmo pedido, o alvo ainda existe, a trava de clique (350 ms) já passou
 * e, para permitir, o Permitir está liberado. Qualquer dúvida: ignora
 */
export function acceptAskKey(target: AskKeysTarget | null, armed: boolean, key: { id: string; action: AskKeyAction }): boolean {
  if (!target || !armed || target.id !== key.id) return false
  if (key.action === 'allow') return target.allow
  return key.action === 'deny'
}

/** As teclas que aparecem nas dicas dos botões: só as que o host de fato registrou (uma tecla em conflito não aparece) */
export function askKeyHints(target: AskKeysTarget | null, host: AskKeysHost): { allow: boolean; deny: boolean } {
  if (!target || (host.state !== 'on' && host.state !== 'conflict')) return { allow: false, deny: false }
  const lostAllow = host.state === 'conflict' && (host.reason === 'allow' || host.reason === 'both')
  const lostDeny = host.state === 'conflict' && (host.reason === 'deny' || host.reason === 'both')
  return { allow: target.allow && !lostAllow, deny: !lostDeny }
}

/** O estado dos atalhos em palavras para a linha dos Ajustes */
export function askKeysStatus(on: boolean, host: AskKeysHost): { text: string; tone: 'ok' | 'warn' | 'bad' | 'off' } {
  if (!on) return { text: 'Desligados: responda pelos botões', tone: 'off' }
  if (host.state === 'conflict') {
    const which = host.reason === 'allow' ? 'Ctrl+Alt+Enter' : host.reason === 'deny' ? 'Ctrl+Alt+Backspace' : 'Estes atalhos'
    return { text: `Outro programa já usa ${which}`, tone: 'bad' }
  }
  if (host.state === 'paused') return { text: 'Pausados: ' + (PAUSE_REASON[host.reason ?? ''] ?? 'notch carregando'), tone: 'warn' }
  if (host.state === 'on') return { text: 'Ativos no pedido que está na tela', tone: 'ok' }
  return { text: 'Valem quando um pedido aparece', tone: 'off' }
}

const PAUSE_REASON: Record<string, string> = { game: 'Modo Jogo', fullscreen: 'tela cheia', anticheat: 'anti-cheat aberto', noUi: 'notch carregando' }
