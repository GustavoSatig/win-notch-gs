import { useEffect } from 'react'

// Celular aceso enquanto o visualizador da tela ou o touchpad estão abertos: sem isso o celular apaga vendo a tela parada, a aba some e a sessão cai por ociosidade.
// Usa a Screen Wake Lock API (`navigator.wakeLock.request('screen')`). Ela solta o bloqueio sozinha quando a aba some; por isso pede de novo ao voltar a ficar visível.
// Sem a API (ou com o pedido negado, ex.: economia de bateria) nada acontece: o app segue como antes.

export interface WakeLockSentinelLike {
  release(): Promise<void>
  addEventListener(type: 'release', listener: () => void): void
}
export interface WakeLockNavigator {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockSentinelLike> }
}
export interface WakeLockDocument {
  visibilityState: string
  addEventListener(type: 'visibilitychange', listener: () => void): void
  removeEventListener(type: 'visibilitychange', listener: () => void): void
}

/** O núcleo (testado com navegador falso em tools/testes/tela-fluxo.test.mjs): `start` pede o bloqueio, `stop` solta e para de pedir */
export function createWakeLock(nav: WakeLockNavigator, doc: WakeLockDocument) {
  let wanted = false
  let pending = false
  let sentinel: WakeLockSentinelLike | null = null

  const acquire = async () => {
    if (!wanted || sentinel || pending || !nav.wakeLock || doc.visibilityState !== 'visible') return
    pending = true
    try {
      const next = await nav.wakeLock.request('screen')
      if (!wanted) {
        // pararam enquanto o pedido andava
        void next.release().catch(() => {})
        return
      }
      sentinel = next
      next.addEventListener('release', () => {
        if (sentinel === next) sentinel = null
      })
    } catch {
      // negado (economia de bateria, aba sem foco): sem tela acesa, nada mais
    } finally {
      pending = false
    }
  }
  const onVisible = () => {
    if (doc.visibilityState === 'visible') void acquire()
  }

  return {
    start() {
      if (wanted) return
      wanted = true
      doc.addEventListener('visibilitychange', onVisible)
      void acquire()
    },
    stop() {
      if (!wanted) return
      wanted = false
      doc.removeEventListener('visibilitychange', onVisible)
      const held = sentinel
      sentinel = null
      if (held) void held.release().catch(() => {})
    },
    /** o bloqueio está ativo agora */
    get held() {
      return sentinel !== null
    },
  }
}

/** Mantém o celular aceso enquanto `active` for verdadeiro (e a página estiver visível) */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || typeof document === 'undefined') return
    const lock = createWakeLock(navigator as unknown as WakeLockNavigator, document)
    lock.start()
    return () => lock.stop()
  }, [active])
}
