import { fetchPushKey, removeSubscription, sendSubscription, type NoteTarget } from './phone-api'
import { bytesToUrlBase64, pushStatus, urlBase64ToBytes, type ApiErrorKind, type PushStatus } from './phone-logic'

// Push por note no navegador do celular. Cada note tem a própria ponte, a própria chave VAPID e a própria inscrição:
//  · o note do painel (o do endereço aberto) usa o service worker da raiz, o que o main.tsx registra;
//  · os outros notes usam o MESMO sw.js registrado com o escopo ./n/<id>/ (nenhuma página mora ali: o escopo só separa as inscrições
//    e diz ao sw.js de qual note veio o aviso). A inscrição só vale com a chave VAPID da ponte do note.

/** O que o push precisa do note: endereço, token e id (o id escolhe o escopo do service worker) */
export interface PushNote extends NoteTarget {
  id: string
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
async function subscriptionForKey(reg: ServiceWorkerRegistration, key: string, createWhenMissing: boolean): Promise<PushSubscription | null> {
  const bytes = urlBase64ToBytes(key)
  if (!bytes) return null
  let sub = await reg.pushManager.getSubscription()
  const hadOne = sub !== null
  if (sub && bytesToUrlBase64(sub.options.applicationServerKey) !== key) {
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
    const sent = await sendSubscription(note, sub.toJSON())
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

/** Ao abrir o note: quem já ligou o aviso entrega de novo a inscrição (a ponte pode ter perdido a dele por 410 ou troca de chave) */
export async function syncPush(note: PushNote): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') return
  const reg = await registration(note)
  if (!reg) return
  const key = await fetchPushKey(note)
  if (!key.ok) return
  try {
    const sub = await subscriptionForKey(reg, key.data, false)
    if (sub) await sendSubscription(note, sub.toJSON())
  } catch {
    // sem inscrição agora: o cartão de avisos mostra o estado e deixa ligar de novo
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
