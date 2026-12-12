import { useEffect } from 'react'
import { Camera, Mic } from 'lucide-react'
import { requestAppIcons, useAppIcons } from '../lib/app-icons'
import { usePrivacy } from '../hooks/use-privacy'
import { privacyTitle, type PrivacyKind, type PrivacyUse } from '../lib/system-icons'

// Chips de privacidade do notch fechado e do dock: microfone (âmbar) e câmera (verde) enquanto algum app usa. Sem clique e sem animação
// (notch fechado não anima em loop); os apps vão na dica. Somem sozinhos quando o uso acaba (o host manda a lista vazia)
export function PrivacyChip() {
  const { mic, cam } = usePrivacy()
  const icons = useAppIcons()

  // Ícone do primeiro app de cada chip (o host manda a chave 'app:*'; o ícone chega por image)
  useEffect(() => {
    requestAppIcons([mic[0]?.icon ?? null, cam[0]?.icon ?? null])
  }, [mic, cam])

  if (mic.length === 0 && cam.length === 0) return null
  return (
    <>
      {mic.length > 0 && <PrivacyDot kind="mic" uses={mic} icons={icons} />}
      {cam.length > 0 && <PrivacyDot kind="cam" uses={cam} icons={icons} />}
    </>
  )
}

function PrivacyDot({ kind, uses, icons }: { kind: PrivacyKind; uses: PrivacyUse[]; icons: ReadonlyMap<string, string> }) {
  const title = privacyTitle(kind, uses)
  const src = uses[0]?.icon ? icons.get(uses[0].icon) : undefined
  const Glyph = kind === 'mic' ? Mic : Camera
  return (
    <span
      role="img"
      title={title}
      aria-label={title}
      className={`flex items-center gap-1 rounded-full px-1.5 py-[3px] text-[11px] font-semibold tabular-nums ${kind === 'mic' ? 'bg-amber-400/15 text-amber-300' : 'bg-emerald-400/15 text-emerald-300'}`}
    >
      <Glyph size={12} />
      {src && <img src={src} alt="" draggable={false} className="size-3 shrink-0 rounded-[3px] object-contain" />}
      {uses.length > 1 && uses.length}
    </span>
  )
}
