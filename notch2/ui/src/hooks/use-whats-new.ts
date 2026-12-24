import { useCallback, useEffect, useRef, useState } from 'react'
import raw from '../data/novidades.json'
import type { Capabilities } from '../lib/capabilities'
import { pushNotice } from '../lib/notices'
import { newsCount, newsDecision, newsTitle, parseNews, NEWS_CARD_MS, NEWS_FREE_MS, NEWS_SEEN_KEY, NEWS_SETTLE_MS, type NewsOffer } from '../lib/whats-new'

/** As novidades de todas as versões (entram no build) */
export const NEWS = parseNews(raw)

// As chaves guardadas ao carregar a página, antes de qualquer gravação: dizem se é atualização ou instalação nova
const BOOT_KEYS = readKeys()

function readKeys(): string[] {
  try {
    return Object.keys(localStorage)
  } catch {
    return []
  }
}

function readSeen(): string | null {
  try {
    return localStorage.getItem(NEWS_SEEN_KEY)
  } catch {
    return null
  }
}

function markSeen(version: string) {
  try {
    localStorage.setItem(NEWS_SEEN_KEY, version)
  } catch {
    // sem espaço: o cartão volta na próxima abertura
  }
}

// ---------- Abrir o Sobre já na lista (cartão e sino) ----------

let listWanted = false

/** Quem abre os Ajustes › Sobre logo depois quer a lista de novidades no lugar da página */
export function wantNewsList() {
  listWanted = true
}

/** A página Sobre leu o pedido ao montar */
export const newsListWanted = () => listWanted
export function clearNewsListWanted() {
  listWanted = false
}

// ---------- O cartão ----------

/**
 * Cartão "Notch atualizado" depois de uma atualização: espera 6 s e um momento livre (`track`, lib/whats-new.ts › newsFree), aparece uma vez por versão
 * e fica 30 s. Marca como visto e grava no sino ao aparecer; se o notch fechar antes, tenta na próxima abertura. Um timer só, e só com novidade pendente
 */
export function useWhatsNew({ hostVersion, platform }: Capabilities): { news: NewsOffer | null; dismiss: () => void; track: (free: boolean) => void } {
  const [news, setNews] = useState<NewsOffer | null>(null)
  const due = useRef<NewsOffer | null>(null)
  const free = useRef(false)
  const wait = useRef<number | undefined>(undefined)
  const hide = useRef<number | undefined>(undefined)

  const arm = useCallback(() => {
    window.clearTimeout(wait.current)
    if (!due.current || !free.current || document.hidden) return
    wait.current = window.setTimeout(() => {
      const offer = due.current
      if (!offer) return
      due.current = null
      markSeen(offer.version)
      pushNotice({ id: `news:${offer.version}`, source: 'news', priority: 'normal', title: newsTitle(offer.version), text: newsCount(offer.count), actions: [{ kind: 'openNews', label: 'Ver' }], at: Date.now() })
      setNews(offer)
      hide.current = window.setTimeout(() => setNews(null), NEWS_CARD_MS)
    }, Math.max(NEWS_FREE_MS, NEWS_SETTLE_MS - performance.now()))
  }, [])

  const track = useCallback(
    (now: boolean) => {
      free.current = now
      arm()
    },
    [arm],
  )

  useEffect(() => {
    const decision = newsDecision(NEWS, { seen: readSeen(), current: hostVersion, platform, keys: BOOT_KEYS })
    if (decision?.action === 'mark') markSeen(hostVersion)
    due.current = decision?.action === 'show' ? decision.offer : null
    arm()
  }, [hostVersion, platform, arm])

  // janela escondida (tela cheia, sono): espera voltar
  useEffect(() => {
    document.addEventListener('visibilitychange', arm)
    return () => {
      document.removeEventListener('visibilitychange', arm)
      window.clearTimeout(wait.current)
      window.clearTimeout(hide.current)
    }
  }, [arm])

  const dismiss = useCallback(() => {
    window.clearTimeout(hide.current)
    setNews(null)
  }, [])

  return { news, dismiss, track }
}
