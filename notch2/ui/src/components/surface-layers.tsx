import type { CSSProperties } from 'react'
import { SHOULDER } from '../lib/bounds'
import type { EdgeLimit } from '../lib/edge-limit'
import { GLASS_SHINE_TOP } from '../lib/glass'
import type { SurfaceKind } from '../lib/style'
import { GlassLayer } from './glass-layer'
import { useGlassLayer, type GlassPlace } from '../hooks/use-glass-layer'

interface SurfaceLayersProps {
  kind: SurfaceKind
  /** limite do Claude na linha de baixo (só na faixa fechada e na base do dock); null = só o brilho */
  limit?: EdgeLimit | null
  /** recuo da barra do limite nas pontas (o raio dos cantos de baixo) */
  inset?: number
  /** curvas dos cantos de cima (ombros) ligando a peça à borda da tela; padrão: só na caixa do Modo Notch */
  shoulders?: boolean
  /** vidro fosco: onde esta superfície está na janela (sem isso, ou sem vidro ligado, o fundo é opaco como sempre) */
  glass?: GlassPlace
}

// Camadas da superfície (brilho, curvas, fundo, borda e a barra do limite) num lugar só: notch, dock e a prévia do Estilo desenham igual.
// As cores vêm das variáveis do Estilo no .notch de fora (styleVars); data-glow, data-hidden, data-floating e data-solid ficam nele.
// box: caixa do Modo Notch (com as curvas do topo); dockBase: base do dock (brilho por dentro, sem mudar a área clicável); card: cartão em cima do dock
export function SurfaceLayers({ kind, limit = null, inset = 0, shoulders = kind === 'box', glass }: SurfaceLayersProps) {
  const layer = useGlassLayer(glass)
  // com vidro as curvas do topo levam a mesma mistura de fundo e papel de parede; sem isso ficariam mais escuras que a caixa
  const shoulderColor = layer?.top ? { '--shoulder': `color-mix(in srgb, #fff ${Math.round(layer.shine * GLASS_SHINE_TOP * 100)}%, color-mix(in srgb, var(--bg-top, #060609) ${Math.round(layer.alpha * 100)}%, ${layer.top}))` } : undefined
  return (
    <>
      {kind !== 'dockBase' && <div className="notch-glow" />}
      {shoulders && (
        <>
          <div className="notch-shoulder notch-shoulder-left" style={{ width: SHOULDER, height: SHOULDER, left: -SHOULDER, ...shoulderColor } as CSSProperties} />
          <div className="notch-shoulder notch-shoulder-right" style={{ width: SHOULDER, height: SHOULDER, right: -SHOULDER, ...shoulderColor } as CSSProperties} />
        </>
      )}
      {layer && <GlassLayer src={layer.src} style={layer.style} />}
      <div className="notch-surface" data-glass={layer ? '' : undefined} style={layer ? ({ '--glass-a': layer.alpha } as CSSProperties) : undefined} />
      {layer && layer.shine > 0 && <div className="notch-glass-shine" data-attached={shoulders || undefined} style={{ '--glass-shine': layer.shine } as CSSProperties} aria-hidden />}
      {/* por dentro: depois do fundo, senão o fundo cobre */}
      {kind === 'dockBase' && <div className="notch-glow" />}
      <div className="notch-border" />
      {limit && (
        // por cima da borda de baixo; a faixa de 5 px só serve para a dica (title)
        <div
          className="notch-limit"
          data-kind={kind}
          data-stale={limit.stale}
          title={limit.title}
          role="meter"
          aria-label={limit.title}
          aria-valuenow={limit.percent}
          style={{ left: inset, right: inset, '--limit-c': limit.color } as CSSProperties}
        >
          <div className="notch-limit-fill" style={{ width: `${limit.percent}%` }} />
        </div>
      )}
    </>
  )
}
