import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchClip, fetchOutbox, fetchPc, fetchState, fetchSummary, linkHealth, type NoteTarget } from './phone-api'
import { linkState, retryDelayMs, type LinkState } from './link-health'
import type { ApiErrorKind } from './phone-logic'
import { pageShowWakes, type LiveSummary } from './summary-logic'
import { markResumeData, markResumeStart } from './open-timing'

// Fonte única do que o detalhe de um note mostra e que muda sozinho: estado e pedidos do Claude, números do PC, texto e arquivo que o PC deixou.
// Uma consulta só (GET /api/summary) que a ponte segura até haver novidade; voltou, a próxima já sai. Tela escondida = nenhuma consulta.
// Ponte antiga (sem /api/summary, 404) = as quatro rotas de antes, a cada 3 s. LiveLoop é a parte sem React (testada em tools/testes/resumo.test.mjs).
// Voltar à tela (visibilitychange, online, pageshow que veio do cache) recomeça a consulta, mas eventos que chegam juntos viram um reinício só
// (`wake`): sem isso a 1ª consulta da abertura era cortada pelo `pageshow` e a segunda levava 429 da ponte.

/** Ritmo das rotas separadas, no plano B de ponte antiga */
export const LEGACY_POLL_MS = 3000
/** Espera antes de tentar de novo quando a ponte diz que já há uma consulta aberta deste aparelho (429) */
export const BUSY_RETRY_MS = 400
/** Mínimo entre uma falha e a nova tentativa (a saúde da conexão pode dizer 0 quando o erro não é de caminho) */
export const MIN_RETRY_MS = 2000
/** Eventos de volta à tela (visível, online, pageshow) que chegam enquanto a consulta saída há menos que isto ainda não respondeu se juntam a ela */
export const JOIN_MS = 1000

export type LiveFailure = ApiErrorKind | 'old' | 'busy'
export type LiveResult = { ok: true; data: LiveSummary } | { ok: false; error: LiveFailure }
export type LiveEvent = { kind: 'data'; data: LiveSummary; mode: LiveMode } | { kind: 'error'; error: ApiErrorKind; mode: LiveMode }
export type LiveMode = 'summary' | 'legacy'

export interface LiveDeps {
  /** Uma consulta do resumo; `since` null = responde na hora */
  summary: (since: string | null, signal: AbortSignal) => Promise<LiveResult>
  /** As rotas separadas juntas num resumo só (ponte antiga) */
  legacy: (signal: AbortSignal) => Promise<LiveResult>
  /** Espera `ms` (ou até o sinal abortar) */
  sleep: (ms: number, signal: AbortSignal) => Promise<void>
  /** Quanto esperar depois de uma falha de rede (saúde da conexão); 0 = sem falha anotada */
  retryMs: () => number
}

/** Laço de consulta de um note: começa com `start()`, para com `stop()`, recomeça na hora com `refresh()` */
export class LiveLoop {
  private abort: AbortController | null = null
  private mode: LiveMode = 'summary'
  /** Quando saiu a consulta que ainda não respondeu (null = nenhuma no ar: dormindo depois de uma falha, ou parado) */
  private inFlightAt: number | null = null

  private readonly deps: LiveDeps
  private readonly onEvent: (event: LiveEvent) => void

  constructor(deps: LiveDeps, onEvent: (event: LiveEvent) => void) {
    this.deps = deps
    this.onEvent = onEvent
  }

  get running(): boolean {
    return this.abort !== null
  }

  get currentMode(): LiveMode {
    return this.mode
  }

  /** (Re)começa do zero, tentando o resumo de novo (a ponte pode ter sido atualizada) */
  start(): void {
    this.mode = 'summary'
    this.begin()
  }

  /** Para a consulta aberta (tela escondida, troca de note) */
  stop(): void {
    this.abort?.abort()
    this.abort = null
    this.inFlightAt = null
  }

  /**
   * Voltou à tela (visível, internet, página do cache): recomeça do zero, a não ser que a consulta atual tenha saído há menos de `JOIN_MS` e ainda não
   * tenha voltado: então os eventos juntos viram um reinício só (a consulta que já está no ar vale). Depois de uma falha, ou com a consulta velha (em espera), recomeça.
   */
  wake(now: number = Date.now()): void {
    if (this.abort && this.inFlightAt !== null && now - this.inFlightAt < JOIN_MS) return
    this.start()
  }

  /** Larga a consulta aberta e lê de novo na hora (depois de uma ação, de um aviso, da internet que voltou) */
  refresh(): void {
    if (this.abort) this.begin()
  }

  private begin(): void {
    this.abort?.abort()
    const controller = new AbortController()
    this.abort = controller
    void this.run(controller)
  }

  private async run(controller: AbortController): Promise<void> {
    const { signal } = controller
    let since: string | null = null
    let busy = 0
    while (!signal.aborted) {
      this.inFlightAt = Date.now()
      const result: LiveResult = this.mode === 'legacy' ? await this.deps.legacy(signal) : await this.deps.summary(since, signal)
      if (signal.aborted) return
      this.inFlightAt = null
      if (result.ok) {
        busy = 0
        since = result.data.etag || null
        this.onEvent({ kind: 'data', data: result.data, mode: this.mode })
        if (this.mode === 'legacy') await this.deps.sleep(LEGACY_POLL_MS, signal)
        continue
      }
      if (result.error === 'old') {
        this.mode = 'legacy'
        continue
      }
      if (result.error === 'busy') {
        // a consulta de antes ainda está aberta na ponte (ela solta quando percebe que a conexão caiu): espera um pouco e pede de novo, sem etag
        busy += 1
        since = null
        if (busy > 10) this.onEvent({ kind: 'error', error: 'server', mode: this.mode })
        await this.deps.sleep(BUSY_RETRY_MS, signal)
        continue
      }
      since = null
      this.onEvent({ kind: 'error', error: result.error, mode: this.mode })
      // dono diferente e aparelho desconectado não melhoram esperando; o resto tenta de novo no ritmo da saúde da conexão
      await this.deps.sleep(Math.max(MIN_RETRY_MS, this.deps.retryMs()), signal)
    }
  }
}

/** Espera `ms`, acordando antes se o sinal abortar */
export function sleepAbortable(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve()
    const timer = window.setTimeout(done, ms)
    function done() {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

/** Ponte antiga: as quatro rotas separadas viram um resumo. Só o estado é obrigatório; o resto que falhar fica sem aquele pedaço */
export async function legacySummary(note: NoteTarget, signal: AbortSignal): Promise<LiveResult> {
  const [state, pc, clip, outbox] = await Promise.all([fetchState(note), fetchPc(note), fetchClip(note), fetchOutbox(note)])
  if (signal.aborted) return { ok: false, error: 'network' }
  if (!state.ok) return { ok: false, error: state.error }
  // revogado em qualquer rota vale para todas
  if (!pc.ok && pc.error === 'revoked') return { ok: false, error: 'revoked' }
  return { ok: true, data: { etag: '', state: state.data, pc: pc.ok ? pc.data : null, clipboard: clip.ok ? clip.data : null, outbox: outbox.ok ? outbox.data : [] } }
}

export interface NoteLive {
  /** O que se sabe do note agora (null até a 1ª resposta e depois de "desconectado") */
  summary: LiveSummary | null
  /** Motivo da falha mostrado na tela (null = nada a dizer; a 1ª ou 2ª falha de rede vira só "Reconectando…" em `link`) */
  error: ApiErrorKind | null
  /** Saúde da conexão com o note (link-health.ts) */
  link: LinkState
  /** Lê de novo na hora */
  refresh: () => void
}

/**
 * Liga o laço ao ciclo da tela: consulta só com a página visível; ao voltar para a tela, quando a internet volta e quando o aviso (push) leva o toque até aqui, lê na hora.
 * Mesma regra de mostrar falha que o detalhe sempre teve: na 1ª e 2ª falha de rede o que já estava na tela fica e `link` vira 'retrying'.
 */
export function useNoteLive(note: NoteTarget): NoteLive {
  const { host, token } = note
  const [summary, setSummary] = useState<LiveSummary | null>(null)
  const [error, setError] = useState<ApiErrorKind | null>(null)
  const [link, setLink] = useState<LinkState>('ok')
  const loop = useRef<LiveLoop | null>(null)

  useEffect(() => {
    const target = { host, token }
    const next = new LiveLoop(
      {
        summary: (since, signal) => fetchSummary(target, since, signal),
        legacy: (signal) => legacySummary(target, signal),
        sleep: sleepAbortable,
        retryMs: () => retryDelayMs(linkHealth(host)),
      },
      (event) => {
        const state = linkState(linkHealth(host), Date.now())
        setLink(state)
        if (event.kind === 'data') {
          markResumeData()
          setSummary(event.data)
          setError(null)
        } else if ((event.error === 'network' || event.error === 'starting') && state === 'retrying') {
          setError(null) // 1ª ou 2ª falha: faixa "Reconectando…", o que já estava na tela fica
        } else {
          if (event.error === 'revoked') setSummary(null)
          setError(event.error)
        }
      },
    )
    loop.current = next
    const visible = () => document.visibilityState === 'visible'
    const begin = () => {
      if (visible()) next.start()
    }
    // volta à tela: os eventos que chegam juntos (visível + online + pageshow) viram um reinício só
    const onWake = () => {
      if (visible()) next.wake()
    }
    const onVisible = () => {
      if (visible()) {
        markResumeStart() // "última volta do segundo plano" na folha Conexão
        next.wake()
      } else next.stop()
    }
    // só a página que volta do cache (bfcache) conta: o pageshow da abertura comum não faz nada, senão cortava a 1ª consulta
    const onPageShow = (event: PageTransitionEvent) => {
      if (pageShowWakes(event)) onWake()
    }
    // a consulta aberta não percebe sozinha que a internet caiu: larga e pede de novo, que falha na hora e mostra "Reconectando…"
    const onOffline = () => next.refresh()
    const onMessage = (event: MessageEvent) => {
      const t = (event.data as { t?: unknown } | null)?.t
      if (t === 'pedido' || t === 'area' || t === 'arquivo') next.refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onWake)
    window.addEventListener('offline', onOffline)
    window.addEventListener('pageshow', onPageShow)
    navigator.serviceWorker?.addEventListener('message', onMessage)
    begin()
    return () => {
      next.stop()
      loop.current = null
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onWake)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('pageshow', onPageShow)
      navigator.serviceWorker?.removeEventListener('message', onMessage)
    }
  }, [host, token])

  const refresh = useCallback(() => loop.current?.refresh(), [])
  return { summary, error, link, refresh }
}
