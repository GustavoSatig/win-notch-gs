import { controlErrorKind, parsePc, type ActionBody, type ControlError, type PcData } from './control-logic'
import { parseApps, parseRunning, type AppsData, type RunningData } from './apps-logic'
import { ICON_MAX_BYTES } from './icon-logic'
import { parseShortcuts, type ShortcutsData } from './shortcuts-logic'
import { clipErrorKind, parseClipInfo, type ClipErrorKind, type ClipInfo } from './clipboard-logic'
import { downloadErrorKind, parseOutbox, type DownloadErrorKind, type OutboxFile } from './download-logic'
import { shareErrorKind, type ShareError } from './share-logic'
import { parseLink, type LinkInfo } from './connection-logic'
import { buzz } from './haptic'
import { newPageId, pageQuery, parseSummary, sinceQuery, summaryQuery, SUMMARY_WAIT_MS, type LiveSummary } from './summary-logic'
import { markFirstSummary } from './open-timing'
import { classifyFailure, EMPTY_HEALTH, recordFailure, recordSuccess, requestTimeoutMs, type LinkHealth } from './link-health'
import { answerErrorKind, errorKind, noteUrl, parseNotice, parsePushInfo, parseState, pushTestKind, type AnswerBody, type ApiErrorKind, type NoticeData, type PhoneStateData, type PushInfo, type PushTestKind } from './phone-logic'

// Cliente da ponte de um note. Toda chamada HTTP da PWA passa por aqui: o endereço vem do note (noteUrl só aceita /api/... de um host
// de note) e o token do note só entra no cabeçalho da chamada ao endereço DELE. Sem cookie, sem seguir redirecionamento, sem Referer.
// Tempo limite: de 4 a 10 s conforme a latência medida (link-health.ts); cada consulta de tempo padrão alimenta a saúde da conexão do note.

/** O que uma chamada precisa saber do note: o endereço e o token dele */
export interface NoteTarget {
  host: string
  token: string
}

const TIMEOUT_MS = 4000

/** Id desta carga da página (8 hex, só em memória): vai como `c` no resumo e no espelho, e a ponte troca a consulta antiga da mesma página pela nova */
export const PAGE_ID = newPageId()

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiErrorKind }

// Saúde da conexão por endereço de note (só na memória da página): todas as consultas de tempo padrão dos cards, do detalhe e das abas alimentam a mesma
const links = new Map<string, LinkHealth>()

/** Saúde da conexão com o note (EMPTY_HEALTH se ainda não houve consulta) */
export function linkHealth(host: string): LinkHealth {
  return links.get(host) ?? EMPTY_HEALTH
}

/** Esquece o que se sabe da conexão com o note (o aparelho foi removido; também usado pelos testes) */
export function resetLinkHealth(host?: string): void {
  if (host === undefined) links.clear()
  else links.delete(host)
}

/**
 * Uma chamada à ponte. `timeoutMs` omitido = tempo adaptativo (4 a 10 s) e a consulta conta para a saúde da conexão; com tempo próprio (long-poll do espelho,
 * texto da área de transferência) não conta. 502/503/504 sem o JSON da ponte (o `serve` não achou a ponte) viram 503 "iniciando", igual ao que a ponte manda.
 * `health` troca isso: 'full' = conta o tempo e as falhas · 'alive' = só zera as falhas no sucesso e conta as falhas (consulta que fica aberta: o tempo dela não diz nada da rede) · 'none'.
 */
async function call(host: string, path: string, init: RequestInit, timeoutMs?: number, query = '', health?: 'full' | 'alive' | 'none'): Promise<{ status: number; json: unknown }> {
  const url = noteUrl(host, path)
  if (!url) return { status: 0, json: null }
  const mode = health ?? (timeoutMs === undefined ? 'full' : 'none')
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), timeoutMs ?? requestTimeoutMs(linkHealth(host)))
  const startedAt = Date.now()
  if (init.signal) init.signal.addEventListener('abort', () => abort.abort(), { once: true })
  let result: { status: number; json: unknown }
  try {
    const res = await fetch(url + query, { ...init, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: abort.signal })
    let json: unknown = null
    try {
      json = await res.json()
    } catch {
      // corpo vazio ou não JSON
    }
    result = { status: res.status, json }
  } catch {
    // quem cancelou foi o chamador (troca de tela): não é falha de conexão
    if (init.signal?.aborted) return { status: 0, json: null }
    result = { status: 0, json: null }
  } finally {
    window.clearTimeout(timer)
  }
  const failure = classifyFailure(result.status, result.json)
  if (failure === 'starting') result = { status: 503, json: { error: 'iniciando' } }
  if (mode === 'full') links.set(host, failure ? recordFailure(linkHealth(host), failure, Date.now()) : recordSuccess(linkHealth(host), Date.now() - startedAt))
  else if (mode === 'alive') links.set(host, failure ? recordFailure(linkHealth(host), failure, Date.now()) : { ...linkHealth(host), failures: 0, firstFailAt: 0, lastFailAt: 0, kind: null })
  return result
}

const auth = (note: NoteTarget) => ({ Authorization: `Bearer ${note.token}` })
const jsonAuth = (note: NoteTarget) => ({ ...auth(note), 'Content-Type': 'application/json' })

/** Troca o código do QR pelo token deste aparelho no note `host` (ainda sem token: o código vale uma vez) */
export async function pair(host: string, code: string, name: string): Promise<ApiResult<{ token: string; pcName: string; deviceId: string }>> {
  const { status, json } = await call(host, '/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name }) })
  const body = json as { token?: unknown; pcName?: unknown; deviceId?: unknown } | null
  if (status === 200 && body && typeof body.token === 'string') {
    return { ok: true, data: { token: body.token, pcName: typeof body.pcName === 'string' ? body.pcName : '', deviceId: typeof body.deviceId === 'string' ? body.deviceId : '' } }
  }
  return { ok: false, error: status === 200 ? 'server' : errorKind(status, 'pair') }
}

/** Estado do PC: notch, Modo Jogo, sessões e pedidos do Claude */
export async function fetchState(note: NoteTarget): Promise<ApiResult<PhoneStateData>> {
  const { status, json } = await call(note.host, '/api/state', { headers: auth(note) })
  if (status === 200) {
    const data = parseState(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/**
 * Resumo do note numa consulta só (GET /api/summary): estado, números do PC, texto e arquivo do PC. Com `since` (o etag da resposta anterior) a ponte segura a consulta
 * até haver novidade (20 s no máximo); sem ele responde na hora. 'old' = a ponte não tem a rota (404): quem chama volta às rotas separadas; 'busy' = já há uma consulta
 * aberta deste aparelho (429, a anterior ainda não foi solta). Consulta sem `since` conta o tempo de resposta; a que ficou aberta só conta as falhas.
 * `c` (PAGE_ID) vai em toda consulta: a ponte nova troca a antiga desta página em vez de dar 429 (ponte antiga ignora). 204 = a consulta foi trocada por uma mais nova.
 */
export async function fetchSummary(note: NoteTarget, since: string | null, signal?: AbortSignal): Promise<{ ok: true; data: LiveSummary } | { ok: false; error: ApiErrorKind | 'old' | 'busy' }> {
  const held = sinceQuery(since) !== ''
  const { status, json } = await call(note.host, '/api/summary', { headers: auth(note), signal }, held ? SUMMARY_WAIT_MS : undefined, summaryQuery(since, PAGE_ID), held ? 'alive' : 'full')
  if (status === 200) {
    const data = parseSummary(json)
    if (data) markFirstSummary()
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  if (status === 404) return { ok: false, error: 'old' }
  if (status === 429 || status === 204) return { ok: false, error: 'busy' }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Como este celular chega ao PC (direta ou pelo relé) e o que está de pé no PC: só códigos, nunca IP nem nome. 404 = notch de versão sem esta rota (vira erro 'server') */
export async function fetchLink(note: NoteTarget): Promise<ApiResult<LinkInfo>> {
  const { status, json } = await call(note.host, '/api/link', { headers: auth(note) })
  if (status === 200) {
    const data = parseLink(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Responde um pedido do Claude. 409 = já respondido, sumiu ou notch fechado/Modo Jogo */
export async function answerRequest(note: NoteTarget, body: AnswerBody): Promise<ApiResult<null>> {
  buzz() // toque leve ao responder (Permitir, Negar...)
  const { status, json } = await call(note.host, '/api/claude/answer', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify(body) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: answerErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Estado do PC (bateria, CPU, volume, energia...) e cota do Claude. Sempre 200 na ponte: o notch fechado vem em `problem` */
export async function fetchPc(note: NoteTarget): Promise<ApiResult<PcData>> {
  const { status, json } = await call(note.host, '/api/pc', { headers: auth(note) })
  if (status === 200) {
    const data = parsePc(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Pede UMA ação da lista da ponte (mídia, volume, mudo, Modo Jogo, energia, Avell, bloquear). Só devolve o motivo em palavras; nada do corpo de erro vai à tela */
export async function sendAction(note: NoteTarget, body: ActionBody): Promise<{ ok: true } | { ok: false; error: ControlError }> {
  if (body.action !== 'sound.volume') buzz() // toque leve em energia e ações (o volume muda aos poucos: sem vibrar a cada passo)
  const { status, json } = await call(note.host, '/api/action', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify(body) })
  if (status === 200) return { ok: true }
  return { ok: false, error: controlErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Apps do Menu Iniciar do PC e os fixados (ids opacos). Sempre 200 na ponte: o motivo da falta vem em `problem` */
export async function fetchApps(note: NoteTarget): Promise<ApiResult<AppsData>> {
  const { status, json } = await call(note.host, '/api/apps', { headers: auth(note) })
  if (status === 200) {
    const data = parseApps(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Apps abertos agora no PC (ids opacos, com o estado de "fechando") */
export async function fetchRunning(note: NoteTarget): Promise<ApiResult<RunningData>> {
  const { status, json } = await call(note.host, '/api/running', { headers: auth(note) })
  if (status === 200) {
    const data = parseRunning(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/**
 * Ícone (PNG de 32 px, até 24 KB) de um app da lista de abertos: GET /api/running/icon?id= com o Bearer. Um <img src> direto não manda o token, por isso
 * a tela busca aqui e usa uma URL de blob. Qualquer falha (404, jogo, rede, resposta que não é PNG pequeno) = `null`: a tela fica na letra do nome.
 * O id vai na URL, que não carrega nome nem token; mesma regra de endereço, sem cookie, sem Referer.
 */
export async function fetchRunningIcon(note: NoteTarget, id: string, signal?: AbortSignal): Promise<Blob | null> {
  const url = /^[0-9a-f]{12}$/.test(id) ? noteUrl(note.host, '/api/running/icon') : null
  if (!url) return null
  const abort = new AbortController()
  const timer = window.setTimeout(() => abort.abort(), TIMEOUT_MS)
  if (signal) {
    if (signal.aborted) abort.abort()
    else signal.addEventListener('abort', () => abort.abort(), { once: true })
  }
  try {
    const res = await fetch(`${url}?id=${id}`, { headers: auth(note), cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: abort.signal })
    if (res.status !== 200 || !/^image\/png\b/i.test(res.headers.get('Content-Type') ?? '')) return null
    const blob = await res.blob()
    return blob.size > 0 && blob.size <= ICON_MAX_BYTES ? new Blob([blob], { type: 'image/png' }) : null
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
  }
}

/** Atalhos configurados no PC (id, nome, ícone e se pedem confirmação). Sempre 200 na ponte: o motivo da falta vem em `problem` */
export async function fetchShortcuts(note: NoteTarget): Promise<ApiResult<ShortcutsData>> {
  const { status, json } = await call(note.host, '/api/shortcuts', { headers: auth(note) })
  if (status === 200) {
    const data = parseShortcuts(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  return { ok: false, error: errorKind(status, 'state') }
}

/** O texto que o PC deixou para este celular (GET /api/clipboard): 200 com { id, length, createdAt } ou 204 (nada esperando). Nunca traz o texto */
export async function fetchClip(note: NoteTarget): Promise<{ ok: true; data: ClipInfo | null } | { ok: false; error: ClipErrorKind }> {
  const { status, json } = await call(note.host, '/api/clipboard', { headers: auth(note) })
  if (status === 204) return { ok: true, data: null }
  if (status === 200) return { ok: true, data: parseClipInfo(json) }
  return { ok: false, error: clipErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Pega o texto (uso único): a ponte entrega uma vez e esquece. 410 = já foi copiado, venceu ou sumiu. O texto fica só na memória de quem chamou */
export async function takeClip(note: NoteTarget, id: string): Promise<{ ok: true; text: string } | { ok: false; error: ClipErrorKind }> {
  const { status, json } = await call(note.host, '/api/clipboard/take', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ id }) }, 6000)
  const text = (json as { text?: unknown } | null)?.text
  if (status === 200 && typeof text === 'string') return { ok: true, text }
  return { ok: false, error: status === 200 ? 'server' : clipErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Manda o texto do celular para a área de transferência do PC (POST /api/clipboard); o PC responde em até 3 s */
export async function sendClip(note: NoteTarget, text: string): Promise<{ ok: true } | { ok: false; error: ClipErrorKind }> {
  const { status, json } = await call(note.host, '/api/clipboard', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ text }) }, 8000)
  if (status === 200) return { ok: true }
  return { ok: false, error: clipErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Arquivos que o PC deixou para este celular (GET /api/outbox): nome, tamanho e prazo; nunca o caminho. Lista vazia = nada esperando */
export async function fetchOutbox(note: NoteTarget): Promise<{ ok: true; data: OutboxFile[] } | { ok: false; error: DownloadErrorKind }> {
  const { status, json } = await call(note.host, '/api/outbox', { headers: auth(note) })
  if (status === 200) return { ok: true, data: parseOutbox(json) }
  return { ok: false, error: downloadErrorKind(status, (json as { error?: unknown } | null)?.error) }
}

/**
 * Baixa o arquivo do PC (GET /api/outbox/<id>, uso único): fetch com o Bearer, lê aos pedaços para mostrar o progresso e devolve o Blob.
 * Sem tempo limite (o arquivo pode ter 100 MB no 4G); `abort` cancela e a ponte deixa o link valer até vencer. Mesmo endereço, sem cookie, sem Referer
 */
export async function downloadOutbox(note: NoteTarget, id: string, onProgress: (received: number, total: number) => void, abort?: AbortSignal): Promise<{ ok: true; blob: Blob } | { ok: false; error: DownloadErrorKind }> {
  const url = /^[0-9a-f]{32}$/.test(id) ? noteUrl(note.host, `/api/outbox/${id}`) : null
  if (!url) return { ok: false, error: 'gone' }
  try {
    const res = await fetch(url, { headers: auth(note), cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: abort })
    if (res.status !== 200) {
      let body: unknown = null
      try {
        body = await res.json()
      } catch {
        // sem corpo
      }
      return { ok: false, error: downloadErrorKind(res.status, (body as { error?: unknown } | null)?.error) }
    }
    const total = Number(res.headers.get('Content-Length')) || 0
    const type = res.headers.get('Content-Type') || 'application/octet-stream'
    if (!res.body) {
      const blob = await res.blob()
      onProgress(blob.size, blob.size)
      return { ok: true, blob }
    }
    const reader = res.body.getReader()
    const parts: BlobPart[] = []
    let received = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(value as BlobPart)
      received += value.byteLength
      onProgress(received, total)
    }
    if (total > 0 && received !== total) return { ok: false, error: 'network' } // cortou no meio: não entrega arquivo pela metade
    return { ok: true, blob: new Blob(parts, { type }) }
  } catch (error) {
    if (abort?.aborted) return { ok: false, error: 'network' }
    return { ok: false, error: error instanceof RangeError ? 'memory' : 'network' }
  }
}

/**
 * Para onde o toque num aviso leva (GET /api/notice): `{ r }` = o pedido do aviso, `{ s }` = a sessão que terminou. 'old' = a ponte não tem a rota (404): quem chama procura o pedido
 * na lista do resumo. Não conta para a saúde da conexão (só as falhas, como o resumo); cancelável.
 */
export async function fetchNotice(note: NoteTarget, which: { r: string } | { s: string }, signal?: AbortSignal): Promise<{ ok: true; data: NoticeData } | { ok: false; error: ApiErrorKind | 'old' }> {
  const query = 'r' in which ? `?r=${encodeURIComponent(which.r)}` : `?s=${encodeURIComponent(which.s)}`
  const { status, json } = await call(note.host, '/api/notice', { headers: auth(note), signal }, TIMEOUT_MS, query, 'alive')
  if (status === 200) {
    const data = parseNotice(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  if (status === 404) return { ok: false, error: 'old' }
  return { ok: false, error: errorKind(status, 'state') }
}

/** Chave pública VAPID da ponte (para o navegador se inscrever no push) */
export async function fetchPushKey(note: NoteTarget): Promise<ApiResult<string>> {
  const { status, json } = await call(note.host, '/api/push/key', { headers: auth(note) })
  const key = (json as { key?: unknown } | null)?.key
  if (status === 200 && typeof key === 'string') return { ok: true, data: key }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}

/**
 * Entrega a inscrição de push deste aparelho à ponte. `level` = nível do service worker (sw.js, PUSH_LEVEL): a ponte só manda os tipos de push que ele entende;
 * ponte antiga ignora o campo.
 */
export async function sendSubscription(note: NoteTarget, subscription: PushSubscriptionJSON, level = 1): Promise<ApiResult<null>> {
  const { status } = await call(note.host, '/api/push/subscribe', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ endpoint: subscription.endpoint, keys: subscription.keys, v: level }) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : status === 400 ? 'invalid' : 'server' }
}

/** Estado do aviso deste aparelho na ponte (GET /api/push/status). 'old' = ponte sem a rota (404): o cartão só não mostra a última entrega */
export async function fetchPushInfo(note: NoteTarget): Promise<{ ok: true; data: PushInfo } | { ok: false; error: ApiErrorKind | 'old' }> {
  const { status, json } = await call(note.host, '/api/push/status', { headers: auth(note) })
  if (status === 200) {
    const data = parsePushInfo(json)
    return data ? { ok: true, data } : { ok: false, error: 'server' }
  }
  if (status === 404) return { ok: false, error: 'old' }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}

/** Pede à ponte um aviso de teste só para este aparelho (POST /api/push/test). O prazo é maior: a ponte espera o servidor de push responder. Não conta para a saúde da conexão */
export async function sendPushTest(note: NoteTarget): Promise<{ kind: PushTestKind }> {
  const { status, json } = await call(note.host, '/api/push/test', { method: 'POST', headers: auth(note) }, 15000)
  return { kind: pushTestKind(status, (json as { error?: unknown } | null)?.error) }
}

/** Tira a inscrição de push deste aparelho da ponte */
export async function removeSubscription(note: NoteTarget): Promise<ApiResult<null>> {
  const { status } = await call(note.host, '/api/push/subscribe', { method: 'DELETE', headers: auth(note) })
  if (status === 200) return { ok: true, data: null }
  return { ok: false, error: status === 401 ? 'revoked' : status === 0 ? 'network' : 'server' }
}

/** "Remover do painel": este aparelho se revoga na ponte do note (204). 401 = já estava revogado (vale como removido); sem resposta = erro de rede */
export async function removeDevice(note: NoteTarget): Promise<ApiResult<null>> {
  const { status } = await call(note.host, '/api/device', { method: 'DELETE', headers: auth(note) })
  if (status === 204 || status === 401) return { ok: true, data: null }
  return { ok: false, error: status === 0 ? 'network' : status === 403 ? 'owner' : 'server' }
}

/**
 * Manda a bateria deste celular ao note (POST /api/battery). Fica de fora da saúde da conexão (`health: 'none'`): é um aviso de passagem, e falhar não é "fora de alcance".
 * 'old' = a ponte não tem a rota (404); `keepalive` deixa o envio terminar mesmo com a página saindo da tela.
 */
export async function sendBattery(note: NoteTarget, reading: { level: number; charging: boolean }, keepalive = false): Promise<'ok' | 'old' | 'fail'> {
  const { status } = await call(note.host, '/api/battery', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ level: reading.level, charging: reading.charging }), keepalive }, TIMEOUT_MS, '', 'none')
  return status === 204 ? 'ok' : status === 404 ? 'old' : 'fail'
}

const MIRROR_WAIT_MS = 35_000 // a ponte segura a consulta até 25 s

/** Long-poll do espelho (GET /api/mirror): devolve o corpo cru e o status; `epoch` só no formato da ponte */
export async function fetchMirror(note: NoteTarget, epoch: string, since: number, signal: AbortSignal): Promise<{ status: number; json: unknown }> {
  const page = pageQuery(PAGE_ID)
  const query = `?epoch=${/^[0-9a-f]{16}$/.test(epoch) ? epoch : ''}&since=${Number.isInteger(since) && since >= 0 ? since : 0}${page ? `&${page}` : ''}`
  return call(note.host, '/api/mirror', { headers: auth(note), signal }, MIRROR_WAIT_MS, query)
}

/** O que o celular fez no notch espelhado (POST /api/ui). 202 = a ponte passou ao PC; o motivo da recusa vem em `error` */
export async function postUi(note: NoteTarget, body: unknown): Promise<{ status: number; error: string }> {
  const { status, json } = await call(note.host, '/api/ui', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify(body) })
  const error = (json as { error?: unknown } | null)?.error
  return { status, error: typeof error === 'string' ? error.slice(0, 20) : '' }
}

// ---------- Compartilhar do Android (link, texto e arquivo para o PC) ----------

export type InboxResult<T> = { ok: true; data: T } | { ok: false; error: ShareError }

const inboxFail = (status: number, json: unknown): { ok: false; error: ShareError } => ({ ok: false, error: shareErrorKind(status, (json as { error?: unknown } | null)?.error) })

/** Manda um link ao PC: vira o cartão "Abrir link do celular?" (nunca abre sozinho) */
export async function sendInboxLink(note: NoteTarget, url: string): Promise<InboxResult<null>> {
  const { status, json } = await call(note.host, '/api/inbox/link', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ url }) })
  return status === 202 ? { ok: true, data: null } : inboxFail(status, json)
}

/** Manda um texto para a área de transferência do PC (a rota é a da fase "Área de transferência"; sem ela o PC responde 404 = notch antigo) */
export async function sendInboxText(note: NoteTarget, text: string): Promise<InboxResult<null>> {
  const { status, json } = await call(note.host, '/api/clipboard', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ text }) })
  return status === 200 || status === 202 || status === 204 ? { ok: true, data: null } : inboxFail(status, json)
}

/** Etapa 1 do arquivo: o PC confere nome e tamanho e devolve o id do envio */
export async function startInbox(note: NoteTarget, file: { name: string; size: number; type: string }): Promise<InboxResult<{ uploadId: string }>> {
  const { status, json } = await call(note.host, '/api/inbox/start', { method: 'POST', headers: jsonAuth(note), body: JSON.stringify({ name: file.name, size: file.size, type: file.type || undefined }) })
  const id = (json as { uploadId?: unknown } | null)?.uploadId
  if (status === 200 && typeof id === 'string' && /^[0-9a-f]{32}$/.test(id)) return { ok: true, data: { uploadId: id } }
  return inboxFail(status === 200 ? 500 : status, json)
}

/** Etapa 2: os bytes crus (XMLHttpRequest só para ter o progresso; mesmo endereço, mesmo Bearer, sem cookie). 15 min no máximo; `abort` cancela */
export function uploadInbox(note: NoteTarget, uploadId: string, file: Blob, onProgress: (sent: number, total: number) => void, abort?: AbortSignal): Promise<InboxResult<{ saved: boolean; risky: boolean }>> {
  return new Promise((resolve) => {
    const url = noteUrl(note.host, `/api/inbox/${uploadId}`)
    if (!url) return resolve({ ok: false, error: 'falhou' })
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.timeout = 15 * 60 * 1000
    xhr.setRequestHeader('Authorization', `Bearer ${note.token}`)
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    xhr.upload.onprogress = (event) => onProgress(event.loaded, event.lengthComputable ? event.total : file.size)
    xhr.onload = () => {
      let json: unknown = null
      try {
        json = JSON.parse(xhr.responseText)
      } catch {
        // sem corpo
      }
      const body = json as { saved?: unknown; risky?: unknown } | null
      if (xhr.status === 200 || xhr.status === 202) resolve({ ok: true, data: { saved: body?.saved === true, risky: body?.risky === true } })
      else resolve(inboxFail(xhr.status, json))
    }
    xhr.onerror = () => resolve({ ok: false, error: 'rede' })
    xhr.ontimeout = () => resolve({ ok: false, error: 'tempo' })
    xhr.onabort = () => resolve({ ok: false, error: 'falhou' })
    abort?.addEventListener('abort', () => xhr.abort(), { once: true })
    xhr.send(file)
  })
}
