import { useEffect, useRef, type ReactNode } from 'react'
import { DISC_LABEL, nextDiscAngle } from '../lib/media-look'
import { onMediaTick } from '../lib/media-tick'

interface VinylDiscProps {
  /** lado do disco em px (a capa é o rótulo, 64% dele) */
  size: number
  /** só o rótulo gira; o disco, os sulcos, o reflexo e o furo ficam parados */
  spinning: boolean
  /** o rótulo (a capa) */
  children?: ReactNode
}

// Disco de vinil: base escura com sulcos e reflexo, a capa redonda no centro e um furo parado.
// Tudo em estilo em linha (o app do celular não carrega index.css nem polish.css).
// O giro (30°/s) usa o relógio único da música (lib/media-tick) e escreve só o `transform` do rótulo, por ref, sem render do React.
// O ângulo fica guardado: ao pausar o rótulo para onde está e, ao voltar, continua dali
export function VinylDisc({ size, spinning, children }: VinylDiscProps) {
  const label = useRef<HTMLDivElement>(null)
  const angle = useRef(0)
  const labelSize = Math.round(size * DISC_LABEL)
  const hole = size >= 150 ? 10 : 5
  useEffect(() => {
    if (!spinning) return
    let last: number | null = null // primeiro passo só marca a hora: nada de salto depois de uma parada
    return onMediaTick((seconds) => {
      const dt = last === null ? 0 : seconds - last
      last = seconds
      angle.current = nextDiscAngle(angle.current, dt)
      if (label.current) label.current.style.transform = `rotate(${angle.current.toFixed(2)}deg)`
    })
  }, [spinning])
  return (
    <div
      data-part="vinyl"
      className="absolute inset-0 overflow-hidden"
      style={{ borderRadius: 9999, backgroundColor: '#0B0B0E', boxShadow: 'inset 0 0 0 1px rgb(255 255 255 / 0.12)' }}
    >
      <div
        aria-hidden
        className="absolute inset-0"
        style={{ backgroundImage: 'repeating-radial-gradient(circle at 50% 50%, rgb(255 255 255 / 0.045) 0 1px, transparent 1px 3px)' }}
      />
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage:
            'conic-gradient(from 20deg, transparent 0deg, rgb(255 255 255 / 0.10) 28deg, transparent 60deg, transparent 180deg, rgb(255 255 255 / 0.08) 208deg, transparent 240deg)',
        }}
      />
      <div
        ref={label}
        data-part="vinyl-label"
        className="absolute overflow-hidden"
        // sem `transform` aqui: um render do React apagaria o ângulo guardado
        style={{ left: '50%', top: '50%', width: labelSize, height: labelSize, marginLeft: -labelSize / 2, marginTop: -labelSize / 2, borderRadius: 9999, willChange: spinning ? 'transform' : undefined }}
      >
        {children}
      </div>
      <div
        aria-hidden
        className="absolute"
        style={{ left: '50%', top: '50%', width: hole, height: hole, marginLeft: -hole / 2, marginTop: -hole / 2, borderRadius: 9999, backgroundColor: '#0B0B0E', boxShadow: '0 0 0 1px rgb(255 255 255 / 0.15)' }}
      />
    </div>
  )
}
