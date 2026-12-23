import type { SettingId } from './settings-pages'
import { queryAnyDoc } from './surface-docs'

/** Evento da busca dos Ajustes (detail = id do ajuste), mandado antes de rolar até ele */
export const REVEAL_EVENT = 'notch:reveal-setting'

let lastReveal: { id: SettingId; at: number } | null = null

/** Ajuste pedido pela busca há menos de 1 s (para a página que ainda está abrindo escolher a aba certa) */
export function recentReveal(): SettingId | null {
  return lastReveal && Date.now() - lastReveal.at < 1000 ? lastReveal.id : null
}

// Rola até o ajuste e acende a linha uma vez (600 ms, sem loop); tenta por alguns quadros porque a página acabou de abrir
// fallback: se a linha não aparecer (ex.: opção do dock no Modo Notch), acende este ajuste no lugar, uma vez
export function revealSetting(id: SettingId, fallback?: SettingId) {
  // avisa a página antes de procurar: ajuste que fica em outra aba (ex.: Neko › Aparência) troca de aba
  lastReveal = { id, at: Date.now() }
  window.dispatchEvent(new CustomEvent<SettingId>(REVEAL_EVENT, { detail: id }))
  let tries = 0
  const go = () => {
    const el = queryAnyDoc(`[data-setting="${id}"]`)
    if (!el) {
      if (++tries < 12) requestAnimationFrame(go)
      else if (fallback && fallback !== id) revealSetting(fallback)
      return
    }
    el.scrollIntoView({ block: 'nearest' })
    el.animate(
      [
        { backgroundColor: 'rgba(52,211,153,0.28)', boxShadow: '0 0 0 1.5px rgba(52,211,153,0.85)', borderRadius: '12px' },
        { backgroundColor: 'rgba(52,211,153,0)', boxShadow: '0 0 0 1.5px rgba(52,211,153,0)', borderRadius: '12px' },
      ],
      { duration: 600, easing: 'ease-out' },
    )
  }
  requestAnimationFrame(go)
}
