import type { CSSProperties, MouseEventHandler, PointerEventHandler, ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { GLOW_MARGIN, NEKO_SEAT, cardCenter, notchCenter } from '../lib/bounds'
import { DOCK_BASE_GAP, DOCK_CARD_GAP, DOCK_H, DOCK_R, DOCK_SIDE_HIT } from '../lib/dock'
import type { CardKind } from '../lib/surface'
import type { SurfaceStyle } from '../lib/settings'
import { styleVars, type SurfaceKind } from '../lib/style'
import { SurfaceLayers } from './surface-layers'
import type { EdgeLimit } from '../lib/edge-limit'

const spring = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 } as const
const CARD_IN = { duration: 0.22, ease: 'easeOut' } as const
const BASE_SWAP = { duration: 0.16, ease: 'easeOut' } as const

export interface DockStackCard {
  kind: CardKind
  w: number
  h: number
  r: number
  /** centro do ícone (menus de app e do "^"); null = meio da janela */
  cx: number | null
}

interface DockStackProps {
  /** base: dock na tela ou só o Neko sentado */
  base: 'dock' | 'neko'
  /** largura do conteúdo do dock (medida pelo DockBar) */
  baseW: number
  dx: number
  card: DockStackCard | null
  /** false nos primeiros instantes de um cartão que apareceu sozinho: os botões ainda não recebem clique */
  armed: boolean
  moodColor: string
  glow: boolean
  /** Estilo do dock (surfaceFor(style, 'dock')) e se a janela não tem transparência (variante sólida) */
  look: DockLook
  /** conteúdo da base (Neko sentado ou DockBar) e do cartão; quem sai fica com o conteúdo que tinha (AnimatePresence) */
  baseContent: ReactNode
  cardContent: ReactNode
  /** fim de uma animação (base, cartão ou saída do cartão): a área clicável pode encolher */
  onSettled: () => void
  onPointerEnter: PointerEventHandler
  onPointerLeave: PointerEventHandler
  onClick: MouseEventHandler
  onContextMenu: MouseEventHandler
}

export interface DockLook {
  surface: SurfaceStyle
  solid: boolean
  /** limite do Claude na linha de baixo da base (só com o dock à mostra) */
  limit: EdgeLimit | null
}

// Peça do Modo Dock (.notch flutuante): fundo, borda e brilho (SurfaceLayers, no estilo do dock); o conteúdo vem de fora.
// Neko sentado (hidden): sem fundo, borda nem brilho
function Piece({ part, open, hidden, glow, moodColor, look, style, children }: { part: 'base' | 'card'; open: boolean; hidden: boolean; glow: boolean; moodColor: string; look: DockLook; style: CSSProperties; children: ReactNode }) {
  const kind: SurfaceKind = part === 'base' ? 'dockBase' : 'card'
  return (
    <div className="notch absolute" data-part={part} data-open={open} data-hidden={hidden} data-floating="true" data-glow={glow} data-solid={look.solid} style={{ ...styleVars(look.surface, moodColor, kind), ...style } as CSSProperties}>
      <SurfaceLayers kind={kind} limit={part === 'base' && !hidden ? look.limit : null} inset={DOCK_R} />
      <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
        {children}
      </div>
    </div>
  )
}

// Modo Dock em duas camadas: a base (dock ou Neko sentado) e o cartão (aviso, menu ou painel) 8 px acima do dock.
// Um contêiner só recebe a entrada e a saída do mouse: passar do cartão para o dock pelo vão não conta como sair.
// Cada peça fica dentro de uma caixa transparente do tamanho exato da área clicável que o host recorta (bounds.rects).
export function DockStack({ base, baseW, dx, card, armed, moodColor, glow, look, baseContent, cardContent, onSettled, onPointerEnter, onPointerLeave, onClick, onContextMenu }: DockStackProps) {
  const view = { w: window.innerWidth, h: window.innerHeight }
  const bw = base === 'dock' ? baseW : NEKO_SEAT.w
  const bh = base === 'dock' ? DOCK_H : NEKO_SEAT.h
  const bcx = notchCenter(dx, bw, view)
  const cardBottom = DOCK_BASE_GAP + DOCK_H // o cartão encosta no dock (o vão de 8 px fica dentro da caixa dele)

  return (
    <div className="pointer-events-none fixed inset-0 select-none" onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave} onClick={onClick} onContextMenu={onContextMenu}>
      {/* Base: 0 px em cima, 12 nas laterais e os 6 até a borda de baixo */}
      <motion.div
        className="pointer-events-auto absolute"
        style={{ bottom: 0 }}
        initial={false}
        animate={{ left: bcx - bw / 2 - DOCK_SIDE_HIT, width: bw + 2 * DOCK_SIDE_HIT, height: bh + DOCK_BASE_GAP }}
        transition={spring}
        onAnimationComplete={onSettled}
      >
        <Piece part="base" open={false} hidden={base === 'neko'} glow={glow} moodColor={moodColor} look={look} style={{ left: DOCK_SIDE_HIT, right: DOCK_SIDE_HIT, top: 0, bottom: DOCK_BASE_GAP, borderRadius: base === 'dock' ? DOCK_R : 0 }}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={base} className="absolute inset-0" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} transition={BASE_SWAP}>
              {baseContent}
            </motion.div>
          </AnimatePresence>
        </Piece>
      </motion.div>

      {/* Cartão: margem do brilho em cima e dos lados; embaixo desce até o dock (sem vão na área clicável) */}
      <AnimatePresence onExitComplete={onSettled}>
        {card && <CardBox key="card" card={card} view={view} bottom={cardBottom} armed={armed} glow={glow} moodColor={moodColor} look={look} content={cardContent} onSettled={onSettled} />}
      </AnimatePresence>
    </div>
  )
}

function CardBox({ card, view, bottom, armed, glow, moodColor, look, content, onSettled }: { card: DockStackCard; view: { w: number; h: number }; bottom: number; armed: boolean; glow: boolean; moodColor: string; look: DockLook; content: ReactNode; onSettled: () => void }) {
  const cx = cardCenter(card, view)
  const box = { left: cx - card.w / 2 - GLOW_MARGIN, width: card.w + 2 * GLOW_MARGIN, height: card.h + GLOW_MARGIN + DOCK_CARD_GAP }
  const panel = card.kind === 'panel'
  return (
    <motion.div
      className="pointer-events-auto absolute"
      style={{ bottom, transformOrigin: '50% 100%' }}
      initial={{ opacity: 0, y: 8, scale: 0.97, ...box }}
      animate={{ opacity: 1, y: 0, scale: 1, ...box }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ default: spring, opacity: CARD_IN, y: CARD_IN, scale: CARD_IN }}
      onAnimationComplete={onSettled}
    >
      <Piece part="card" open={panel} hidden={false} glow={glow} moodColor={moodColor} look={look} style={{ left: GLOW_MARGIN, right: GLOW_MARGIN, top: GLOW_MARGIN, bottom: DOCK_CARD_GAP, borderRadius: card.r }}>
        <AnimatePresence initial={false} mode="popLayout">
          {/* Painel já nasce no tamanho final, preso embaixo: o layout dele não é refeito a cada quadro */}
          <motion.div
            key={card.kind}
            className={panel ? 'absolute left-1/2' : 'absolute inset-0'}
            style={{ ...(panel ? { width: card.w, height: card.h, marginLeft: -card.w / 2, bottom: 0 } : null), pointerEvents: armed ? undefined : 'none' }}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={CARD_IN}
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </Piece>
    </motion.div>
  )
}
