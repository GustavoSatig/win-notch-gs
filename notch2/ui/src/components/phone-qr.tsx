import { useMemo } from 'react'
import { qrShape } from '../lib/qr'

// QR do pareamento: fundo branco e margem de 2 módulos (leitura da câmera); o endereço leva o código no fragmento
export function PhoneQr({ text, size }: { text: string; size: number }) {
  const shape = useMemo(() => qrShape(text), [text])
  const margin = 2
  const total = shape.size + margin * 2
  return (
    <svg role="img" aria-label="QR Code para conectar o celular" width={size} height={size} viewBox={`0 0 ${total} ${total}`} shapeRendering="crispEdges" className="shrink-0 rounded-lg">
      <rect width={total} height={total} fill="#ffffff" />
      <path d={shape.path} transform={`translate(${margin} ${margin})`} fill="#000000" />
    </svg>
  )
}
