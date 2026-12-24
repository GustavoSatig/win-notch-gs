// Atalhos do cartão de permissão do Claude: Ctrl+Alt+Enter permite e Ctrl+Alt+Backspace nega. Funções puras (só import type): rodam também no node --test (tools/testes/atalho-pedido.test.mjs).
// Na pergunta: Ctrl+Alt da esquerda + número escolhe a opção e Ctrl+Alt+Enter envia a de várias escolhas (questionKeysTarget e acceptQuestionKey).
// O host (ask-keys.ps1) só registra a tecla e avisa; quem decide é a interface, que confere de novo o que está na tela (askKeysTarget e acceptAskKey).
import type { PermissionRequest } from './claude'
import { isDesktopAppRequest } from './claude-origin'

/** Qual atalho foi apertado: allow = Ctrl+Alt+Enter (permite), deny = Ctrl+Alt+Backspace (nega) */
export type AskKeyAction = 'allow' | 'deny'

/** O que o host avisa: um dos dois acima ou um número da pergunta (`option`, de 1 a 6) */
export interface AskKeyPress {
  id: string
  action: AskKeyAction | 'option'
  option?: number
}

/** Estado que o host manda: off (ajuste desligado) | idle (ligado, sem pedido na tela) | on (registrado) | paused (jogo, tela cheia, anti-cheat, notch carregando, AltGr usado na pergunta) | conflict (outro programa já usa a combinação) */
export type AskKeysState = 'off' | 'idle' | 'on' | 'paused' | 'conflict'

export interface AskKeysHost {
  state: AskKeysState
  reason: string | null
  /** em conflito: os números da pergunta que outro programa já usa */
  taken?: readonly number[]
}

/** O cartão precisa ficar parado na tela tanto tempo antes de o Ctrl+Alt+Enter valer: ninguém permite sem ter visto o cartão */
export const ASK_KEYS_SETTLE_MS = 1500

/** Os números da pergunta vão até aqui (a grade do cartão vai até 6); da 7ª opção em diante, só clique */
export const ASK_KEY_OPTIONS_MAX = 6
/** Escolha única: a opção fica acesa tanto tempo antes de a resposta sair */
export const ASK_KEY_FLASH_MS = 250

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
export function acceptAskKey(target: AskKeysTarget | null, armed: boolean, key: AskKeyPress): boolean {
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
    const which = host.reason === 'allow' ? 'Ctrl+Alt+Enter' : host.reason === 'deny' ? 'Ctrl+Alt+Backspace' : host.reason === 'options' ? takenNames(host.taken) : 'estes atalhos'
    return { text: `Outro programa já usa ${which}`, tone: 'bad' }
  }
  if (host.state === 'paused') return { text: 'Pausados: ' + (PAUSE_REASON[host.reason ?? ''] ?? 'notch carregando'), tone: 'warn' }
  if (host.state === 'on') return { text: 'Ativos no pedido que está na tela', tone: 'ok' }
  return { text: 'Valem quando um pedido aparece', tone: 'off' }
}

const PAUSE_REASON: Record<string, string> = { game: 'Modo Jogo', fullscreen: 'tela cheia', anticheat: 'anti-cheat aberto', noUi: 'notch carregando', altgr: 'AltGr em uso nesta pergunta' }

/** "Ctrl+Alt+2 e 3" (os números que outro programa já usa) */
function takenNames(taken: readonly number[] | undefined): string {
  if (!taken?.length) return 'Ctrl+Alt+número'
  return 'Ctrl+Alt+' + (taken.length === 1 ? taken[0] : `${taken.slice(0, -1).join(', ')} e ${taken[taken.length - 1]}`)
}

// ---------- pergunta ----------

/** Como a tecla de uma opção aparece na dica dela (`option` de 1 a 6) */
export const questionKeyName = (option: number) => `Ctrl+Alt da esquerda + ${option}`

/** A pergunta aceita teclas? Nem fila, nem plano, nem a lida da janela do Claude Desktop (`desk-`) */
export function canQuestionKeys(ask: Pick<PermissionRequest, 'id' | 'queue' | 'plan' | 'questions'>): boolean {
  return Boolean(ask.questions?.length) && !ask.queue && !ask.plan && !isDesktopAppRequest(ask.id)
}

/** A pergunta está inteira à vista? O texto não rola e o cartão não passa do teto (1 px de folga do arredondamento) */
export function questionInView(size: { textFull: number; textShown: number; height: number; maxHeight: number }): boolean {
  return size.textFull <= size.textShown + 1 && size.height <= size.maxHeight + 1
}

export interface QuestionKeysInput {
  /** capacidade, ajuste, cartão da pergunta na tela e fora de chamada */
  on: boolean
  id: string
  /** qual das perguntas do pedido está na tela (de 0) */
  step: number
  /** quantas opções ela tem */
  options: number
  multi: boolean
  /** quantas estão marcadas (várias escolhas) */
  picked: number
  /** a pergunta está inteira à vista (questionInView) */
  whole: boolean
  /** "Outra resposta" aberta, ou a resposta já saiu */
  blocked: boolean
  /** o cartão está parado nesta pergunta há ASK_KEYS_SETTLE_MS */
  settled: boolean
}

export interface QuestionKeysTarget {
  id: string
  step: number
  /** os números valem de 1 até aqui */
  options: number
  /** Ctrl+Alt+Enter envia (várias escolhas, com algo marcado) */
  allow: boolean
}

/** A pergunta para a qual o host deve registrar os números, ou null (nada registrado). Ao contrário da permissão, nenhuma tecla vale antes da espera: toda tecla aqui responde */
export function questionKeysTarget(input: QuestionKeysInput): QuestionKeysTarget | null {
  if (!input.on || !input.id || input.options < 1 || !input.whole || input.blocked || !input.settled) return null
  return { id: input.id, step: input.step, options: Math.min(input.options, ASK_KEY_OPTIONS_MAX), allow: input.multi && input.picked > 0 }
}

export interface QuestionKeyHints {
  /** os números (de 1 a 6) que valem agora */
  options: readonly number[]
  /** Ctrl+Alt+Enter envia */
  send: boolean
}

/** Os selos do cartão: só as teclas que o host de fato registrou (um número em conflito não aparece; os outros continuam) */
export function questionKeyHints(target: QuestionKeysTarget | null, host: AskKeysHost): QuestionKeyHints {
  if (!target || (host.state !== 'on' && host.state !== 'conflict')) return { options: [], send: false }
  const conflict = host.state === 'conflict'
  const both = conflict && host.reason === 'both'
  // conflito nos números sem dizer quais: na dúvida, nenhum
  const lostAll = conflict && (host.reason === 'options' || both) && !host.taken?.length
  const numbers = Array.from({ length: target.options }, (_, i) => i + 1)
  return {
    options: lostAll ? [] : numbers.filter((n) => !conflict || !host.taken?.includes(n)),
    send: target.allow && !(conflict && (host.reason === 'allow' || both)),
  }
}

/** O aperto que o host avisou vale para a pergunta da tela? O mesmo pedido, a trava de clique vencida e só tecla com selo à vista */
export function acceptQuestionKey(target: QuestionKeysTarget | null, hints: QuestionKeyHints, armed: boolean, key: AskKeyPress): boolean {
  if (!target || !armed || target.id !== key.id) return false
  if (key.action === 'allow') return target.allow && hints.send
  return key.action === 'option' && key.option !== undefined && key.option <= target.options && hints.options.includes(key.option)
}
