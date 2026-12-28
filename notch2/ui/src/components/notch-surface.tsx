import type { CSSProperties, MouseEventHandler, PointerEventHandler, ReactNode, WheelEventHandler } from 'react'
import { AnimatePresence, motion, type Transition } from 'motion/react'
import { SurfaceLayers } from './surface-layers'
import { styleVars, thinLineColor } from '../lib/style'
import { SHOULDER, THIN_GLOW } from '../lib/bounds'
import { contentMotion, type MotionLevel } from '../lib/motion'
import type { EdgeLimit } from '../lib/edge-limit'
import type { SurfaceStyle } from '../lib/settings'
import type { Mode } from '../lib/notch-modes'

interface NotchSurfaceProps {
  mode: Mode
  /** painel aberto neste notch (data-open) */
  open: boolean
  floating: boolean
  /** a ilha abre para cima (solta na metade de baixo da tela) */
  up: boolean
  /** folga entre a ilha e a borda da janela do lado da tela */
  gap: number
  dragging: boolean
  /** centro da caixa na janela (px) */
  center: number
  size: { w: number; h: number; r: number }
  sizeMotion: Transition
  motionLevel: MotionLevel
  style: SurfaceStyle
  solid: boolean
  moodColor: string
  glow: boolean
  /** limite do Claude na linha de baixo (só com a faixa fechada) */
  edge: EdgeLimit | null
  /** bordas dos avisos que esperam atrás do cartão (0 a 2): faixas de 5 px na margem do brilho, recuadas 12 e 24 px */
  stack?: number
  /** false nos primeiros instantes de um cartão que apareceu sozinho: os botões ainda não recebem clique */
  armed: boolean
  onPointerDown: PointerEventHandler
  onPointerEnter: PointerEventHandler
  onPointerLeave: PointerEventHandler
  onClick: MouseEventHandler
  onContextMenu: MouseEventHandler
  /** roda do mouse no volume (faixa fechada e barra de volume); ausente = a roda não faz nada aqui */
  onWheel?: WheelEventHandler
  /** fim da animação de tamanho: a área clicável pode encolher */
  onSettled: () => void
  /** conteúdo da caixa (Neko pendurado, linha fina, faixa ou o cartão); troca com a animação de entrada e saída */
  children: ReactNode
}

// Desenho do notch do Modo Notch (e do notch de "Os dois"): a caixa única que cresce, o fundo, a borda, o brilho e o conteúdo.
// Quem decide o que ela mostra (mode, size, conteúdo) é o Notch (notch.tsx); aqui só a casca
export function NotchSurface({ mode, open, floating, up, gap, dragging, center, size, sizeMotion, motionLevel, style, solid, moodColor, glow, edge, armed, stack = 0, onPointerDown, onPointerEnter, onPointerLeave, onClick, onContextMenu, onWheel, onSettled, children }: NotchSurfaceProps) {
  return (
    <motion.div
      className="fixed -translate-x-1/2 select-none"
      style={{ paddingInline: SHOULDER, ...(mode === 'thin' ? (up ? { paddingTop: THIN_GLOW } : { paddingBottom: THIN_GLOW }) : null), ...(up ? { bottom: gap } : { top: floating ? gap : 0 }) }}
      initial={false}
      animate={{ left: center }}
      transition={dragging ? { duration: 0 } : sizeMotion}
      onPointerDown={onPointerDown}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onWheel={onWheel}
    >
      <motion.div
        className="notch relative"
        data-open={open}
        data-hidden={mode === 'hidden'}
        data-thin={mode === 'thin'}
        data-floating={floating}
        data-glow={glow}
        data-solid={solid}
        style={{ ...styleVars(style, moodColor, 'box'), '--thin-c': thinLineColor(style) } as CSSProperties}
        initial={false}
        animate={{
          width: size.w,
          height: size.h,
          borderBottomLeftRadius: size.r,
          borderBottomRightRadius: size.r,
          borderTopLeftRadius: floating ? size.r : 0,
          borderTopRightRadius: floating ? size.r : 0,
        }}
        transition={sizeMotion}
        onAnimationComplete={onSettled}
      >
        {Array.from({ length: stack }, (_, i) => (
          <div key={i} aria-hidden className="notch-stack-edge" data-up={up} style={{ left: 12 * (i + 1), right: 12 * (i + 1), ...(up ? { top: -5 * (i + 1) } : { bottom: -5 * (i + 1) }) }} />
        ))}
        <SurfaceLayers kind="box" limit={mode === 'closed' ? edge : null} inset={size.r} glass={{ cx: center, edge: up ? 'bottom' : 'top', at: up || floating ? gap : 0, size: { w: size.w, h: size.h } }} />

        <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: 'inherit' }}>
          <AnimatePresence initial={false} mode="popLayout">
            {/* Opacidade e deslocamento (lib/motion.ts: a GPU compõe sem redesenhar; blur animado engasgava em GPU integrada). A origem fica do lado
                da borda (em cima; embaixo na ilha que abre para cima): o aviso nasce da pílula.
                Painel aberto já nasce no tamanho final, centrado: o layout dele não é refeito a cada quadro da expansão */}
            <motion.div
              key={mode}
              className={mode === 'open' ? 'absolute left-1/2' : 'absolute inset-0'}
              style={{ ...(mode === 'open' ? { width: size.w, height: size.h, marginLeft: -size.w / 2, ...(up ? { bottom: 0 } : { top: 0 }) } : null), transformOrigin: up ? '50% 100%' : '50% 0%', pointerEvents: armed ? undefined : 'none' }}
              {...contentMotion(motionLevel)}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>
    </motion.div>
  )
}
