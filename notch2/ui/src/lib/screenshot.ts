// Print vira cartão: confere o que o host mandou (`screenshot`, `screenshotResult`), decide quanto o cartão fica e monta os textos.
// O nome e o caminho do arquivo nunca chegam aqui (o nome pode levar título de janela). Sempre sem som: o print responde a um gesto da pessoa.
// Funções puras: rodam também no node --test (tools/testes/print-cartao.test.mjs)
import type { PhoneTransferOut, ScreenshotAction } from '../contracts/messages'
import type { PhoneInfo } from './phone'
import { fileLine, sizeText, type LineTone } from './phone-transfer'

export interface Screenshot {
  /** 16 hex: só vale neste host, por 10 min */
  id: string
  w: number
  h: number
  bytes: number
  /** data:image/jpeg;base64,... de até 192x120; null = veio fora do formato (o cartão mostra o ícone) */
  thumb: string | null
}

/** Quanto o cartão fica na tela (a contagem para com o mouse em cima) */
export const SHOT_CARD_MS = 8000
/** O mouse saiu: o cartão fica ao menos isto */
export const SHOT_LEAVE_MS = 1500
/** "Caminho copiado" antes de fechar */
export const SHOT_COPIED_MS = 1500
/** A linha do envio ao celular antes de fechar (o resto segue em Controle › Celular) */
export const SHOT_SENT_MS = 4000

const ID = /^[0-9a-f]{16}$/
const THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/
const THUMB_MAX = 60_000
const SIDE_MAX = 100_000

const count = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

/** `shot` da mensagem: o print; null = o do cartão foi apagado; undefined = fora do formato (ignorar) */
export function parseScreenshot(value: unknown): Screenshot | null | undefined {
  if (value === null) return null
  if (typeof value !== 'object' || Array.isArray(value)) return undefined
  const o = value as Record<string, unknown>
  if (typeof o.id !== 'string' || !ID.test(o.id)) return undefined
  if (!count(o.w, 1, SIDE_MAX) || !count(o.h, 1, SIDE_MAX) || !count(o.bytes, 1, Number.MAX_SAFE_INTEGER)) return undefined
  const thumb = typeof o.thumb === 'string' && o.thumb.length <= THUMB_MAX && THUMB.test(o.thumb) ? o.thumb : null
  return { id: o.id, w: o.w, h: o.h, bytes: o.bytes, thumb }
}

/** "2560x1600 · 1,2 MB" */
export function shotDetail(shot: Pick<Screenshot, 'w' | 'h' | 'bytes'>): string {
  return `${shot.w}x${shot.h} · ${sizeText(shot.bytes)}`
}

/** Em que pé está o cartão: com os botões (idle e as falhas que deixam tentar de novo) ou só com a linha do que aconteceu, até fechar */
export type ShotStep = 'idle' | 'copyFailed' | 'openFailed' | 'copied' | 'sent' | 'sendFailed'

/** O que a resposta do host muda: o passo e em quanto tempo o cartão fecha (null = fica, com a contagem de sempre; 0 = fecha já) */
export function shotOutcome(action: ScreenshotAction, ok: boolean): { step: ShotStep; closeMs: number | null } {
  if (action === 'send') return { step: ok ? 'sent' : 'sendFailed', closeMs: SHOT_SENT_MS }
  if (action === 'copyPath') return ok ? { step: 'copied', closeMs: SHOT_COPIED_MS } : { step: 'copyFailed', closeMs: null }
  return ok ? { step: 'idle', closeMs: 0 } : { step: 'openFailed', closeMs: null }
}

/** A linha no lugar do tamanho; null = mostra o tamanho. No envio é a mesma linha de Controle › Celular, com "o print" no lugar do nome do arquivo */
export function shotLine(step: ShotStep, out: PhoneTransferOut | null): { text: string; tone: LineTone } | null {
  switch (step) {
    case 'copied':
      return { text: 'Caminho copiado', tone: 'ok' }
    case 'copyFailed':
      return { text: 'Não consegui copiar', tone: 'warn' }
    case 'openFailed':
      return { text: 'Não consegui abrir', tone: 'warn' }
    case 'sent':
      return out?.kind === 'file' ? fileLine({ ...out, name: 'o print' }) : { text: 'Esperando o celular baixar o print', tone: 'busy' }
    case 'sendFailed':
      return out?.kind === 'file' && out.state === 'refused' ? fileLine(out) : { text: 'Não consegui mandar', tone: 'warn' }
    default:
      return null
  }
}

/** Os botões somem quando o cartão só conta o que aconteceu e já vai fechar */
export function shotHasButtons(step: ShotStep): boolean {
  return step === 'idle' || step === 'copyFailed' || step === 'openFailed'
}

/** O botão Celular: ajuste do celular ligado, ponte sem erro e ao menos um aparelho */
export function canSendShot(phoneEnabled: boolean, phone: PhoneInfo): boolean {
  return phoneEnabled && phone.available && phone.state !== null && phone.state.devices.length > 0
}

/** A contagem do cartão: um setTimeout por vez. O mouse em cima para a contagem; ao sair, segue de onde parou (ao menos SHOT_LEAVE_MS) */
export interface ShotCountdown {
  /** print novo ou falha: contagem inteira de novo (com o mouse em cima, espera ele sair) */
  restart: () => void
  /** resultado na tela: fecha em `ms`, com ou sem o mouse em cima */
  finish: (ms: number) => void
  hover: (inside: boolean) => void
  stop: () => void
}

/** `cardMs` = quanto o cartão fica a cada `restart` (o padrão é o do print; o cartão "Vai jogar?" usa o dele) */
export function createShotCountdown(onEnd: () => void, cardMs: number = SHOT_CARD_MS): ShotCountdown {
  let mode: 'off' | 'counting' | 'finishing' = 'off'
  let timer: ReturnType<typeof setTimeout> | undefined
  let endsAt = 0
  let left = 0 // quanto faltava quando a contagem parou
  let over = false
  const run = (ms: number) => {
    clearTimeout(timer)
    endsAt = Date.now() + ms
    timer = setTimeout(() => {
      mode = 'off'
      onEnd()
    }, ms)
  }
  return {
    restart: () => {
      mode = 'counting'
      left = cardMs
      if (over) clearTimeout(timer)
      else run(cardMs)
    },
    finish: (ms) => {
      mode = 'finishing'
      run(ms)
    },
    hover: (inside) => {
      if (over === inside) return
      over = inside
      if (mode !== 'counting') return
      if (inside) {
        clearTimeout(timer)
        left = Math.max(0, endsAt - Date.now())
      } else run(Math.max(left, SHOT_LEAVE_MS))
    },
    stop: () => {
      mode = 'off'
      clearTimeout(timer)
    },
  }
}
