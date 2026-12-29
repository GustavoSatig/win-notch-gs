import { fetchPushInfo, fetchPushKey, removeSubscription, sendSubscription, type NoteTarget } from './phone-api'
import { bytesToUrlBase64, pushStatus, urlBase64ToBytes, type ApiErrorKind, type PushStatus } from './phone-logic'

// Push por note no navegador do celular. Cada note tem a própria ponte, a própria chave VAPID e a própria inscrição:
//  · o note do painel (o do endereço aberto) usa o service worker da raiz, o que o main.tsx registra;
//  · os outros notes usam o MESMO sw.js registrado com o escopo ./n/<id>/ (nenhuma página mora ali: o escopo só separa as inscrições
//    e diz ao sw.js de qual note veio o aviso). A inscrição só vale com a chave VAPID da ponte do note.

/** O que o push precisa do note: endereço, token e id (o id escolhe o escopo do service worker) */
export interface PushNote extends NoteTarget {
  id: string
}

/** Note com o que o aparelho decidiu (panel-store.ts): `wantPush` ausente = ainda não decidido */
export interface SyncNote extends PushNote {
  wantPush?: boolean
}

/** Pergunta ao service worker em que nível está (sw.js, PUSH_LEVEL). Sem resposta em `timeoutMs` (versão antiga, sem o handler) = 1 */
export function askSwLevel(worker: Pick<ServiceWorker, 'postMessage'> | null | undefined, timeoutMs = 1000): Promise<number> {
  return new Promise((resolve) => {
    if (!worker) return resolve(1)
    let channel: MessageChannel
    try {
      channel = new MessageChannel()
    } catch {
      return resolve(1)
    }
    const finish = (level: number) => {
      clearTimeout(timer)
      channel.port1.onmessage = null
      channel.port1.close()
      resolve(level)
    }
    const timer = setTimeout(() => finish(1), timeoutMs)
    channel.port1.onmessage = (event: MessageEvent) => {
      const level = (event.data as { level?: unknown } | null)?.level
      finish(typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 99 ? level : 1)
    }
    try {
      worker.postMessage({ t: 'level' }, [channel.port2])
    } catch {
      finish(1)
    }
  })
}

const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window

/** O note é a origem da página aberta (a PWA foi instalada nele)? */
const isPanelNote = (note: PushNote) => note.host === window.location.host

/** Escopo do service worker do note: a raiz para o note do painel, ./n/<id>/ para os outros */
export const scopeFor = (note: PushNote): string => (isPanelNote(note) ? './' : `./n/${note.id}/`)
const scopeUrl = (note: PushNote) => new URL(scopeFor(note), window.location.href).href

async function registration(note: PushNote): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null
  try {
    return (await navigator.serviceWorker.getRegistration(scopeUrl(note))) ?? null
  } catch {
    return null
  }
}

/** Espera o service worker do escopo ficar ativo (o subscribe do push exige um ativo) */
async function activated(reg: ServiceWorkerRegistration): Promise<ServiceWorkerRegistration> {
  if (reg.active) return reg
  const worker = reg.installing ?? reg.waiting
  if (!worker) throw new Error('sem service worker')
  await new Promise<void>((resolve, reject) => {
    const check = () => {
      if (worker.state === 'activated') resolve()
      else if (worker.state === 'redundant') reject(new Error('redundant'))
    }
    worker.addEventListener('statechange', check)
    check()
  })
  return reg
}

/** Registro do note; os de fora do painel são criados na hora (só quando o aviso é ligado ou conferido) */
async function ensureRegistration(note: PushNote): Promise<ServiceWorkerRegistration> {
  if (isPanelNote(note)) return activated(await navigator.serviceWorker.ready)
  const reg = (await registration(note)) ?? (await navigator.serviceWorker.register('./sw.js', { scope: scopeFor(note) }))
  return activated(reg)
}

/** Estado do aviso deste note neste aparelho (sem falar com a ponte) */
export async function readPushStatus(note: PushNote): Promise<PushStatus> {
  if (!supported()) return 'unsupported'
  const reg = await registration(note)
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null
  return pushStatus({ supported: true, permission: Notification.permission, subscribed: sub !== null })
}

/**
 * Inscrição da chave da ponte. De outra chave (a ponte recriou o VAPID) a velha sai e entra uma nova.
 * Sem inscrição nenhuma: só cria se `createWhenMissing` (ligar o aviso); ao abrir o app não cria, para não desfazer um "Desligar".
 */
async function subscriptionForKey(reg: ServiceWorkerRegistration, key: string, createWhenMissing: boolean, fresh = false): Promise<PushSubscription | null> {
  const bytes = urlBase64ToBytes(key)
  if (!bytes) return null
  let sub = await reg.pushManager.getSubscription()
  const hadOne = sub !== null
  // `fresh`: a inscrição existe aqui mas o servidor de push já a encerrou (404/410 na ponte): a velha sai e entra uma nova
  if (sub && (fresh || bytesToUrlBase64(sub.options.applicationServerKey) !== key)) {
    await sub.unsubscribe().catch(() => false)
    sub = null
  }
  if (!sub && (createWhenMissing || hadOne)) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
  return sub
}

export type PushResult = { ok: true } | { ok: false; reason: 'denied' | 'unsupported' | ApiErrorKind | 'failed'; detail?: string }

/** Em que passo a inscrição falhou e o que o navegador disse (só nome e mensagem curta do erro: nunca chave, endereço nem token) */
function failure(step: string, error: unknown): PushResult {
  const name = error instanceof Error ? error.name : 'Erro'
  const message = error instanceof Error ? error.message.replace(/\s+/g, ' ').slice(0, 90) : ''
  return { ok: false, reason: 'failed', detail: `${step}: ${name}${message ? ` (${message})` : ''}` }
}

/** O service worker pode nunca ficar pronto (app aberto sem registrar): depois de 12 s desiste e diz isso, em vez de deixar o botão girando */
function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('sem resposta em ' + ms / 1000 + ' s')), ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** Pede a permissão (precisa vir de um toque), inscreve no push do note e entrega a inscrição à ponte dele */
export async function enablePush(note: PushNote): Promise<PushResult> {
  if (!supported()) return { ok: false, reason: 'unsupported' }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return { ok: false, reason: 'denied' }
  const key = await fetchPushKey(note)
  if (!key.ok) return { ok: false, reason: key.error }
  let reg: ServiceWorkerRegistration
  try {
    reg = await within(ensureRegistration(note), 12000)
  } catch (error) {
    return failure('serviço do app (service worker)', error)
  }
  let sub: PushSubscription | null
  try {
    sub = await within(subscriptionForKey(reg, key.data, true), 20000)
  } catch (error) {
    return failure('inscrição no push do navegador', error)
  }
  if (!sub) return { ok: false, reason: 'failed', detail: 'a chave de push do note não é válida' }
  try {
    const sent = await sendSubscription(note, sub.toJSON(), await askSwLevel(reg.active))
    return sent.ok ? { ok: true } : { ok: false, reason: sent.error }
  } catch (error) {
    return failure('entrega ao note', error)
  }
}

/** Desliga o aviso: sai do push do aparelho e da ponte do note */
export async function disablePush(note: PushNote): Promise<void> {
  const reg = await registration(note)
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null
  await sub?.unsubscribe().catch(() => false)
  await removeSubscription(note)
}

/** O que a sincronização concluiu: `wantPush` (o que o aparelho quer; undefined = nunca ligou) e `sent` (a inscrição chegou à ponte) */
export interface SyncResult {
  wantPush: boolean | undefined
  sent: boolean
}

/**
 * Ao abrir o app (e ao voltar depois de mais de 1 h): entrega de novo a inscrição à ponte de cada note e recria a que se perdeu (a ponte pode ter perdido
 * a dela por 404/410 do servidor de push, por troca de chave, ou porque o aparelho foi pareado de novo). Regras:
 *  · NUNCA pede permissão: sem a permissão já concedida, não faz nada;
 *  · só recria inscrição se o aparelho quer avisos (`wantPush`): quem desligou não é religado. `wantPush` ausente: quem já tem inscrição neste aparelho
 *    é migrado para true; quem nunca ligou fica como está;
 *  · `fresh` troca a inscrição por uma nova mesmo com a chave igual (a atual foi encerrada pelo servidor de push).
 */
export async function syncPush(note: SyncNote, options: { fresh?: boolean } = {}): Promise<SyncResult> {
  if (!supported() || Notification.permission !== 'granted') return { wantPush: note.wantPush, sent: false }
  let reg = await registration(note)
  let want = note.wantPush
  if (want === undefined) {
    const existing = reg ? await reg.pushManager.getSubscription().catch(() => null) : null
    if (!existing) return { wantPush: undefined, sent: false }
    want = true
  }
  if (!want) return { wantPush: false, sent: false }
  try {
    if (!reg) reg = await within(ensureRegistration(note), 12000)
  } catch {
    return { wantPush: want, sent: false }
  }
  const key = await fetchPushKey(note)
  if (!key.ok) return { wantPush: want, sent: false }
  try {
    // a ponte diz se o servidor de push encerrou a inscrição (lost): então a daqui está morta e a troca é por uma nova
    const info = await fetchPushInfo(note)
    const fresh = options.fresh === true || (info.ok && info.data.state === 'lost')
    const sub = await subscriptionForKey(reg, key.data, true, fresh)
    if (!sub) return { wantPush: want, sent: false }
    const sent = await sendSubscription(note, sub.toJSON(), await askSwLevel(reg.active))
    return { wantPush: want, sent: sent.ok }
  } catch {
    // sem inscrição agora: o cartão de avisos mostra o estado e deixa ligar de novo
    return { wantPush: want, sent: false }
  }
}

/** A sincronização de todos os notes roda de novo quando o app volta depois de mais de 1 h */
export const RESYNC_AFTER_MS = 60 * 60 * 1000
export const syncDue = (lastAt: number | null, now: number): boolean => lastAt === null || now - lastAt > RESYNC_AFTER_MS

/**
 * Sincroniza os notes um por vez, cedendo a vez à tela entre um e outro (nada de rajada de chamadas ao abrir). `onWant` recebe a decisão nova do aparelho
 * (a migração de quem já tinha inscrição). Um note que falha não impede os outros.
 */
export async function syncAllPush(
  notes: readonly SyncNote[],
  onWant: (id: string, want: boolean) => void,
  sync: (note: SyncNote) => Promise<SyncResult> = syncPush,
  pause: () => Promise<void> = () => new Promise((resolve) => setTimeout(resolve, 0)),
): Promise<void> {
  for (const note of notes) {
    try {
      const result = await sync(note)
      if (result.wantPush !== undefined && result.wantPush !== note.wantPush) onWant(note.id, result.wantPush)
    } catch {
      // este note fica para a próxima
    }
    await pause()
  }
}

/** "Remover do painel": limpa o que este aparelho guarda do note (inscrição e o service worker do escopo). Só local, sem rede */
export async function forgetNotePush(note: PushNote): Promise<void> {
  const reg = await registration(note)
  if (!reg) return
  const sub = await reg.pushManager.getSubscription().catch(() => null)
  await sub?.unsubscribe().catch(() => false)
  if (!isPanelNote(note)) await reg.unregister().catch(() => false)
}
