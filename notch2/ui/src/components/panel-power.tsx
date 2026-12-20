import { useEffect, useMemo, useRef, useState } from 'react'
import { Power } from 'lucide-react'
import { PowerMenu } from './power-menu'
import { useRemote } from '../hooks/use-remote'
import { send } from '../lib/bridge'
import type { Capabilities } from '../lib/capabilities'
import { powerItemMessage, powerOptions } from '../lib/power-menu'

/** Largura do menu suspenso (px de CSS) */
export const PANEL_POWER_W = 232

// ⏻ do cabeçalho do painel, depois da engrenagem (como o GNOME): abre um menu suspenso só com a energia (Bloquear, Suspender, Hibernar, Reiniciar…, Desligar…, Sair…).
// Alinhado à direita do botão; clicar fora, Esc ou escolher um item fecha. Escondido no celular (useRemote): lá a energia tem a tela própria, com 3 confirmações
export function PanelPower({ capabilities, onPicked }: { capabilities: Capabilities; onPicked: () => void }) {
  const remote = useRemote()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const opts = useMemo(() => powerOptions(capabilities, ['power']), [capabilities])

  // Clique fora do botão e do menu fecha
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [open])

  if (remote) return null
  return (
    <div ref={root} className="relative ml-1" data-panel-power>
      <button
        type="button"
        title="Desligar e mais"
        aria-label="Desligar e mais"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`grid size-7 place-items-center rounded-full transition hover:bg-white/10 hover:text-white ${open ? 'bg-white/[0.14] text-white' : 'text-white/50'}`}
      >
        <Power size={15} />
      </button>
      {open && (
        <div
          data-panel-power-menu
          className="absolute top-9 right-0 z-50 rounded-xl border border-white/10 bg-[color:var(--bg-mid,#0d0d12)] shadow-xl shadow-black/50"
          style={{ width: PANEL_POWER_W }}
        >
          <PowerMenu
            platform={capabilities.platform}
            {...opts}
            compact
            onRun={(item) => {
              setOpen(false)
              onPicked()
              send(powerItemMessage(item))
            }}
            onClose={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  )
}
