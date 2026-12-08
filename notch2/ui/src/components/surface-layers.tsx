import { SHOULDER } from '../lib/bounds'
import type { SurfaceKind } from '../lib/style'

// Camadas da superfície (brilho, curvas, fundo e borda) num lugar só: notch, dock e a prévia do Estilo desenham igual.
// As cores vêm das variáveis do Estilo no .notch de fora (styleVars); data-glow, data-hidden, data-floating e data-solid ficam nele.
// box: caixa do Modo Notch (com as curvas do topo); dockBase: base do dock (brilho por dentro, sem mudar a área clicável); card: cartão em cima do dock
export function SurfaceLayers({ kind }: { kind: SurfaceKind }) {
  return (
    <>
      {kind !== 'dockBase' && <div className="notch-glow" />}
      {kind === 'box' && (
        <>
          <div className="notch-shoulder notch-shoulder-left" style={{ width: SHOULDER, height: SHOULDER, left: -SHOULDER }} />
          <div className="notch-shoulder notch-shoulder-right" style={{ width: SHOULDER, height: SHOULDER, right: -SHOULDER }} />
        </>
      )}
      <div className="notch-surface" />
      {/* por dentro: depois do fundo, senão o fundo cobre */}
      {kind === 'dockBase' && <div className="notch-glow" />}
      <div className="notch-border" />
    </>
  )
}
