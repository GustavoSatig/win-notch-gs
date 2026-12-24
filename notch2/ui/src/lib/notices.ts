// Central de avisos: um formato único para o que o notch avisa (reunião, bateria baixa e, depois, e-mail),
// com a lista dos últimos guardada no localStorage do WebView2 (sobrevive ao notch reiniciar)

import { isHeld } from './quiet'
import { quietNow } from './quiet-store'

export type NoticeSource = 'meeting' | 'battery' | 'email' | 'usage' | 'agent' | 'work' | 'printer' | 'vpn' | 'reminder' | 'claude' | 'game' | 'script' | 'focus' | 'news'
export type NoticePriority = 'normal' | 'high'

/** Ações são dados (não funções) para poderem ser guardadas; quem executa é a tela */
export type NoticeAction = { kind: 'joinCall'; label: string; url: string; /** some depois disso (ms) */ until?: number } | { kind: 'openNews'; label: string; until?: number }

export interface Notice {
  /** mesmo id substitui o aviso anterior */
  id: string
  source: NoticeSource
  priority: NoticePriority
  title: string
  text: string
  actions: NoticeAction[]
  /** quando aconteceu (ms) */
  at: number
  /** cor de destaque (ex.: cor da agenda) */
  color?: string
  /** chegou durante o silêncio ou o Modo Jogo: o cartão ao sair conta os que ainda não foram vistos (lib/quiet.ts) */
  held?: boolean
  /** quando chegou ao sino (ms); `at` pode ser o horário do fato (a impressora), não o da chegada */
  heldAt?: number
}

const KEY = 'notch.notices'
const SEEN_KEY = 'notch.notices.seen'
const MAX = 30
/** Avisos de script entre os MAX: uma enxurrada deles não apaga reuniões e lembretes */
const MAX_SCRIPT = 10

function load(): Notice[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Notice[]
    return Array.isArray(list) ? list.slice(0, MAX) : []
  } catch {
    return []
  }
}

let notices: Notice[] = load()
let seenAt = Number(localStorage.getItem(SEEN_KEY)) || 0
let snapshot = { notices, seenAt }
const listeners = new Set<() => void>()

function commit() {
  snapshot = { notices, seenAt }
  try {
    localStorage.setItem(KEY, JSON.stringify(notices))
    localStorage.setItem(SEEN_KEY, String(seenAt))
  } catch {
    // sem espaço: a lista continua só na memória
  }
  for (const listener of listeners) listener()
}

/** Os MAX primeiros, com no máximo MAX_SCRIPT de script */
function trim(list: Notice[]): Notice[] {
  let scripts = 0
  return list.filter((n) => n.source !== 'script' || ++scripts <= MAX_SCRIPT).slice(0, MAX)
}

/** Novo aviso no topo da lista (mantém os últimos MAX). Em silêncio ele é marcado `held` aqui, num lugar só (lembrete, foco e VPN nunca; reunião só no Modo Jogo) */
export function pushNotice(notice: Notice) {
  const held = isHeld(notice.source, quietNow())
  const entry: Notice = held ? { ...notice, held: true, heldAt: Date.now() } : notice
  notices = trim([entry, ...notices.filter((n) => n.id !== entry.id)])
  commit()
}

export function clearNotices() {
  notices = []
  commit()
}

/** Abriu a lista: o que está lá deixa de ser novo */
export function markNoticesSeen() {
  seenAt = Date.now()
  commit()
}

export function subscribeNotices(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getNotices = () => snapshot
