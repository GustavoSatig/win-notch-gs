import type { SettingId } from './settings-pages'

// Rola até o ajuste e acende a linha uma vez (600 ms, sem loop); tenta por alguns quadros porque a página acabou de abrir
export function revealSetting(id: SettingId) {
  let tries = 0
  const go = () => {
    const el = document.querySelector<HTMLElement>(`[data-setting="${id}"]`)
    if (!el) {
      if (++tries < 12) requestAnimationFrame(go)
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
