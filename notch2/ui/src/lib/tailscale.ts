// Conexões › Tailscale pelo notch: o que o host manda na mensagem tailscale e os textos da chave (Configurações rápidas e Ajustes › Celular)
// Contrato: CONTRATOS.md §2.11. O host só manda o estado (BackendState) e um motivo de falha: nunca IP, e-mail nem nome de máquina.

export type TailscaleLinkState = 'running' | 'stopped' | 'needsLogin' | 'starting' | 'error' | 'busy'
export type TailscaleReason = 'otherUser' | 'timeout' | 'failed'

export interface TailscaleInfo {
  /** o tailscale.exe existe nesta máquina (e o host respondeu) */
  available: boolean
  state: TailscaleLinkState
  reason: TailscaleReason | null
}

export const EMPTY_TAILSCALE: TailscaleInfo = { available: false, state: 'error', reason: null }

const STATES: readonly string[] = ['running', 'stopped', 'needsLogin', 'starting', 'error', 'busy']
const REASONS: readonly string[] = ['otherUser', 'timeout', 'failed']

/** Aviso antes de desligar com o celular ligado nos Ajustes (o PC sai da tailnet) */
export const TAILSCALE_PHONE_WARNING = 'O celular deixa de alcançar este PC até você ligar de novo aqui.'

/** Mensagem do host -> estado limpo (o que vier fora do contrato vira "sem Tailscale") */
export function parseTailscaleMessage(raw: { available?: unknown; state?: unknown; reason?: unknown }): TailscaleInfo {
  if (raw.available !== true) return EMPTY_TAILSCALE
  const state = typeof raw.state === 'string' && STATES.includes(raw.state) ? (raw.state as TailscaleLinkState) : 'error'
  const reason = typeof raw.reason === 'string' && REASONS.includes(raw.reason) ? (raw.reason as TailscaleReason) : null
  return { available: true, state, reason: state === 'error' || state === 'stopped' ? reason : null }
}

export interface TailscaleView {
  /** frase curta do estado ("Conectado") */
  label: string
  /** explicação (aparece como dica e nos Ajustes) */
  hint: string
  tone: 'ok' | 'warn' | 'bad' | 'idle'
  /** a chave está ligada */
  on: boolean
  /** trabalhando (liga/desliga em andamento ou conectando) */
  busy: boolean
  /** o que um clique faz agora; null = nada (aguardando, sem login ou outro usuário) */
  next: 'on' | 'off' | null
}

/** Estado -> textos e o que o clique faz */
export function describeTailscale(info: TailscaleInfo): TailscaleView {
  // sem estado do host ainda: a chave fica travada até a primeira leitura
  if (!info.available) return { label: 'Lendo…', hint: 'Lendo o estado do Tailscale.', tone: 'idle', on: false, busy: true, next: null }
  switch (info.state) {
    case 'running':
      return { label: 'Conectado', hint: 'Este PC está na tailnet. Desligar tira o celular do alcance dele.', tone: 'ok', on: true, busy: false, next: 'off' }
    case 'stopped':
      if (info.reason === 'otherUser') return otherUser()
      return { label: 'Desconectado', hint: info.reason ? failureText(info.reason) : 'Fora da tailnet. Ligar reconecta sem abrir o app.', tone: info.reason ? 'warn' : 'idle', on: false, busy: false, next: 'on' }
    case 'needsLogin':
      return { label: 'Entrar pelo app', hint: 'Falta entrar na conta: abra o app do Tailscale e entre uma vez. Depois a chave funciona aqui.', tone: 'warn', on: false, busy: false, next: null }
    case 'starting':
      return { label: 'Conectando…', hint: 'Conectando à tailnet.', tone: 'idle', on: true, busy: true, next: null }
    case 'busy':
      return { label: 'Aguarde…', hint: 'Trocando o estado do Tailscale.', tone: 'idle', on: false, busy: true, next: null }
    default:
      if (info.reason === 'otherUser') return otherUser()
      return { label: 'Sem resposta', hint: info.reason ? failureText(info.reason) : 'Não consegui ler o Tailscale. Veja se o serviço está rodando.', tone: 'bad', on: false, busy: false, next: 'on' }
  }
}

function otherUser(): TailscaleView {
  return { label: 'Outro usuário', hint: 'Outro usuário do Windows controla o Tailscale.', tone: 'warn', on: false, busy: false, next: null }
}

function failureText(reason: TailscaleReason): string {
  if (reason === 'timeout') return 'O Tailscale demorou demais para responder. Tente de novo.'
  if (reason === 'otherUser') return 'Outro usuário do Windows controla o Tailscale.'
  return 'Não deu certo. Tente de novo ou use o app do Tailscale.'
}

/**
 * O que apertar a chave faz: liga, desliga direto ou pede confirmação (desligar com o celular ligado nos Ajustes).
 * `phoneOn` = a ponte do celular está ligada (celular.ligado).
 */
export function pressTailscale(view: TailscaleView, phoneOn: boolean): 'on' | 'off' | 'confirm' | null {
  if (view.next === 'on') return 'on'
  if (view.next === 'off') return phoneOn ? 'confirm' : 'off'
  return null
}
