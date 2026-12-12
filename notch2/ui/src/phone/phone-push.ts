import { fetchPushKey, removeSubscription, sendSubscription } from './phone-api'
import { bytesToUrlBase64, pushStatus, urlBase64ToBytes, type ApiErrorKind, type PushStatus } from './phone-logic'

// Push no navegador do celular: inscrição no serviço de push do aparelho (FCM, Apple...) e entrega à ponte.
// A inscrição só vale com a chave VAPID da ponte: se a ponte trocar de chave, a inscrição velha é refeita.

const supported = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null
  try {
    return (await navigator.serviceWorker.getRegistration()) ?? null
  } catch {
    return null
  }
}

/** Estado do aviso neste aparelho (sem falar com a ponte) */
export async function readPushStatus(): Promise<PushStatus> {
  if (!supported()) return 'unsupported'
  const reg = await registration()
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

export type PushResult = { ok: true } | { ok: false; reason: 'denied' | 'unsupported' | ApiErrorKind | 'failed' }

/** Pede a permissão (precisa vir de um toque), inscreve no push e entrega a inscrição à ponte */
export async function enablePush(token: string): Promise<PushResult> {
  if (!supported()) return { ok: false, reason: 'unsupported' }
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return { ok: false, reason: 'denied' }
  const key = await fetchPushKey(token)
  if (!key.ok) return { ok: false, reason: key.error }
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await subscriptionForKey(reg, key.data, true)
    if (!sub) return { ok: false, reason: 'failed' }
    const sent = await sendSubscription(token, sub.toJSON())
    return sent.ok ? { ok: true } : { ok: false, reason: sent.error }
  } catch {
    return { ok: false, reason: 'failed' }
  }
}

/** Desliga o aviso: sai do push do aparelho e da ponte */
export async function disablePush(token: string): Promise<void> {
  const reg = await registration()
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null
  await sub?.unsubscribe().catch(() => false)
  await removeSubscription(token)
}

/** Ao abrir o app: quem já ligou o aviso entrega de novo a inscrição (a ponte pode ter perdido a dele por 410 ou troca de chave) */
export async function syncPush(token: string): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') return
  const reg = await registration()
  if (!reg) return
  const key = await fetchPushKey(token)
  if (!key.ok) return
  try {
    const sub = await subscriptionForKey(reg, key.data, false)
    if (sub) await sendSubscription(token, sub.toJSON())
  } catch {
    // sem inscrição agora: o cartão de avisos mostra o estado e deixa ligar de novo
  }
}
