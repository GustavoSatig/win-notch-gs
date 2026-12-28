import type { CSSProperties, MouseEventHandler, PointerEventHandler, ReactNode } from 'react'
import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { GLOW_MARGIN, NEKO_HANG, NEKO_SEAT, cardCenter, notchCenter } from '../lib/bounds'
import { DOCK_BASE_GAP, DOCK_CARD_GAP, DOCK_H, DOCK_R, DOCK_SIDE_HIT, type DockEdge } from '../lib/dock'
import { AUTOHIDE_SLIDE_REDUCED_S, AUTOHIDE_SLIDE_S, AUTOHIDE_STRIP_H } from '../lib/dock-autohide'
import type { DockAutoHide } from '../hooks/use-dock-autohide'
import type { CardKind } from '../lib/surface'
import type { SurfaceStyle } from '../lib/settings'
import { styleVars, type SurfaceKind } from '../lib/style'
import { SurfaceLayers } from './surface-layers'
import type { GlassPlace } from '../hooks/use-glass-layer'
import type { EdgeLimit } from '../lib/edge-limit'
import { contentMotion, sizeTransition, type MotionLevel } from '../lib/motion'
import { useMotionLevel } from '../hooks/use-motion-level'
import { useSurfaceView } from '../hooks/use-surface-window'

export interface DockStackCard {
  kind: CardKind
  w: number
  h: number
  r: number
  /** centro do ícone (menus de app e do "^"); null = meio da janela */
  cx: number | null
}

interface DockStackProps {
  /** borda da tela: embaixo (flutuando, cartão acima) ou no topo (colado na borda, com os ombros, cartão abaixo) */
  edge: DockEdge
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
  /** esconder sozinho: dock escondido (desce para fora da borda e sobra só a faixa de acordar) e o aviso de o mouse entrar ou sair da janela; ausente = sempre à mostra */
  autoHide?: Pick<DockAutoHide, 'on' | 'hidden' | 'pointer'>
  /** ícones que crescem ligados: o conteúdo do dock não é cortado na borda dele (o ícone crescido sobe um pouco além) */
  overflowVisible?: boolean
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
// Neko (hidden): sem fundo, borda nem brilho. Dock colado no topo (attached): sem flutuar e com os ombros do notch
// glass: onde a peça está na janela (vidro fosco): centro, borda presa e a distância dela
function Piece({ part, open, hidden, attached = false, glow, moodColor, look, style, clip = true, glass, children }: { part: 'base' | 'card'; open: boolean; hidden: boolean; attached?: boolean; glow: boolean; moodColor: string; look: DockLook; style: CSSProperties; clip?: boolean; glass: GlassPlace; children: ReactNode }) {
  const kind: SurfaceKind = part === 'base' ? 'dockBase' : 'card'
  return (
    <div className="notch absolute" data-part={part} data-open={open} data-hidden={hidden} data-floating={!attached} data-glow={glow} data-solid={look.solid} style={{ ...styleVars(look.surface, moodColor, kind), ...style } as CSSProperties}>
      <SurfaceLayers kind={kind} limit={part === 'base' && !hidden ? look.limit : null} inset={DOCK_R} shoulders={attached} glass={glass} />
      <div className={`absolute inset-0 ${clip ? 'overflow-hidden' : ''}`} style={{ borderRadius: 'inherit' }}>
        {children}
      </div>
    </div>
  )
}

// Modo Dock em duas camadas: a base (dock ou Neko sentado) e o cartão (aviso, menu ou painel) 8 px acima do dock (no topo: base colada
// na borda, Neko pendurado e cartão 8 px abaixo).
// Um contêiner só recebe a entrada e a saída do mouse: passar do cartão para o dock pelo vão não conta como sair.
// Cada peça fica dentro de uma caixa transparente do tamanho exato da área clicável que o host recorta (bounds.rects).
export function DockStack({ edge, base, baseW, dx, card, armed, moodColor, glow, look, baseContent, cardContent, onSettled, autoHide, overflowVisible = false, onPointerEnter, onPointerLeave, onClick, onContextMenu }: DockStackProps) {
  const level = useMotionLevel()
  const view = useSurfaceView() // a janela em que o dock está (a principal ou a do dock de "Os dois")
  const top = edge === 'top'
  const neko = top ? NEKO_HANG : NEKO_SEAT
  const bw = base === 'dock' ? baseW : neko.w
  const bh = base === 'dock' ? DOCK_H : neko.h
  const bcx = notchCenter(dx, bw, view)
  // o cartão encosta no dock (o vão de 8 px fica dentro da caixa dele): em cima do dock, ou abaixo dele no topo
  const cardOffset = top ? DOCK_H : DOCK_BASE_GAP + DOCK_H
  const hidden = Boolean(autoHide?.hidden) && base === 'dock' && !card
  // esconder sozinho: o dock desce para fora da borda (no topo, sobe) em 0,2 s; com movimento reduzido, quase de uma vez
  const slide = (level === 'economy' ? AUTOHIDE_SLIDE_REDUCED_S : AUTOHIDE_SLIDE_S)
  const away = top ? -(DOCK_H + 4) : DOCK_H + DOCK_BASE_GAP + 4
  const baseLeft = bcx - bw / 2 - DOCK_SIDE_HIT
  const baseBox = bw + 2 * DOCK_SIDE_HIT

  return (
    <div
      className="pointer-events-none fixed inset-0 select-none"
      onPointerEnter={(event) => {
        autoHide?.pointer(true)
        onPointerEnter(event)
      }}
      onPointerLeave={(event) => {
        autoHide?.pointer(false)
        onPointerLeave(event)
      }}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      {/* Faixa de acordar (esconder sozinho): na borda da tela, da largura do dock. Escondido, só ela recebe o mouse. Fica montada, atrás do dock, também com ele à mostra:
          se saísse debaixo do mouse ao acordar, o navegador não avisaria que o mouse saiu e o dock ficaria preso na tela */}
      {autoHide?.on && base === 'dock' && (
        <div data-dock-wake={hidden ? '' : undefined} className="pointer-events-auto absolute" style={{ left: baseLeft, width: baseBox, height: AUTOHIDE_STRIP_H, ...(top ? { top: 0 } : { bottom: 0 }) }} />
      )}

      {/* Base: embaixo = 0 px em cima, 12 nas laterais e os 6 até a borda de baixo; no topo = colada na borda, 12 nas laterais e sem folga */}
      <motion.div
        className={hidden ? 'pointer-events-none absolute' : 'pointer-events-auto absolute'}
        style={top ? { top: 0 } : { bottom: 0 }}
        initial={false}
        animate={{ left: baseLeft, width: baseBox, height: top ? bh : bh + DOCK_BASE_GAP, y: hidden ? away : 0 }}
        transition={{ ...(sizeTransition(level, 'grow') as object), y: { duration: slide, ease: 'easeOut' } }}
        onAnimationComplete={onSettled}
      >
        <Piece part="base" open={false} hidden={base === 'neko'} attached={top} glow={glow} moodColor={moodColor} look={look} clip={!overflowVisible} glass={{ cx: bcx, edge: top ? 'top' : 'bottom', at: top ? 0 : DOCK_BASE_GAP, size: { w: baseBox - 2 * DOCK_SIDE_HIT, h: bh } }} style={{ left: DOCK_SIDE_HIT, right: DOCK_SIDE_HIT, top: 0, bottom: top ? 0 : DOCK_BASE_GAP, borderRadius: base === 'dock' ? (top ? `0 0 ${DOCK_R}px ${DOCK_R}px` : DOCK_R) : 0 }}>
          <AnimatePresence initial={false} mode="popLayout">
            <motion.div key={base} className="absolute inset-0" {...contentMotion(level)}>
              {baseContent}
            </motion.div>
          </AnimatePresence>
        </Piece>
      </motion.div>

      {/* Cartão: margem do brilho nos lados e longe do dock; do lado do dock vai até encostar nele (sem vão na área clicável) */}
      <AnimatePresence onExitComplete={onSettled}>
        {card && <CardBox key="card" level={level} card={card} view={view} top={top} offset={cardOffset} armed={armed} glow={glow} moodColor={moodColor} look={look} content={cardContent} onSettled={onSettled} />}
      </AnimatePresence>
    </div>
  )
}

function CardBox({ level, card, view, top, offset, armed, glow, moodColor, look, content, onSettled }: { level: MotionLevel; card: DockStackCard; view: { w: number; h: number }; top: boolean; offset: number; armed: boolean; glow: boolean; moodColor: string; look: DockLook; content: ReactNode; onSettled: () => void }) {
  const cx = cardCenter(card, view)
  const box = { left: cx - card.w / 2 - GLOW_MARGIN, width: card.w + 2 * GLOW_MARGIN, height: card.h + GLOW_MARGIN + DOCK_CARD_GAP }
  const panel = card.kind === 'panel'
  // entra e sai deslizando do lado do dock (só no nível fluido; nos outros, só opacidade)
  const slide = level === 'fluid' ? (top ? -8 : 8) : 0
  const enter = contentMotion(level)
  // crescer ou encolher: compara com o tamanho anterior do cartão (estado derivado no render)
  const [prev, setPrev] = useState<{ w: number; h: number; dir: 'grow' | 'shrink' }>({ w: card.w, h: card.h, dir: 'grow' })
  if (card.w !== prev.w || card.h !== prev.h) setPrev({ w: card.w, h: card.h, dir: card.h > prev.h || (card.h === prev.h && card.w >= prev.w) ? 'grow' : 'shrink' })
  const fade = enter.transition
  return (
    <motion.div
      className="pointer-events-auto absolute"
      style={{ ...(top ? { top: offset } : { bottom: offset }), transformOrigin: top ? '50% 0%' : '50% 100%' }}
      initial={{ opacity: 0, y: slide, ...box }}
      animate={{ opacity: 1, y: 0, ...box }}
      exit={{ opacity: 0, y: slide, transition: enter.exit.transition }}
      transition={{ ...(sizeTransition(level, prev.dir) as object), opacity: fade, y: fade }}
      onAnimationComplete={onSettled}
    >
      <Piece part="card" open={panel} hidden={false} glow={glow} moodColor={moodColor} look={look} glass={{ cx, edge: top ? 'top' : 'bottom', at: offset + DOCK_CARD_GAP, size: { w: card.w, h: card.h } }} style={{ left: GLOW_MARGIN, right: GLOW_MARGIN, top: top ? DOCK_CARD_GAP : GLOW_MARGIN, bottom: top ? GLOW_MARGIN : DOCK_CARD_GAP, borderRadius: card.r }}>
        <AnimatePresence initial={false} mode="popLayout">
          {/* Painel já nasce no tamanho final, preso do lado do dock (embaixo; no topo, em cima): o layout dele não é refeito a cada quadro */}
          <motion.div
            key={card.kind}
            className={panel ? 'absolute left-1/2' : 'absolute inset-0'}
            style={{ ...(panel ? { width: card.w, height: card.h, marginLeft: -card.w / 2, ...(top ? { top: 0 } : { bottom: 0 }) } : null), transformOrigin: top ? '50% 0%' : '50% 100%', pointerEvents: armed ? undefined : 'none' }}
            {...enter}
          >
            {content}
          </motion.div>
        </AnimatePresence>
      </Piece>
    </motion.div>
  )
}
