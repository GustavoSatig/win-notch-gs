import type { CSSProperties } from 'react'

/** A imagem do vidro, recortada pela caixa (o raio vem do fundo). Fica por baixo do `.notch-surface` */
export function GlassLayer({ src, style }: { src: string; style: CSSProperties }) {
  return (
    <div className="notch-glass" aria-hidden>
      <div className="notch-glass-img" style={{ backgroundImage: `url(${src})`, ...style }} />
    </div>
  )
}
