import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { motion } from 'motion/react'
import { useNekoGaze } from '../hooks/use-neko-gaze'
import { drawnBox, earPivot, fitGesture, gestureVars, SNOOZE_STROKE, SNOOZE_Z, snoozePath, useNekoGesture, WAVE_PAW, waveVars } from '../hooks/use-neko-gesture'
import { MOODS, type Mood } from '../lib/moods'
import { GAZE_MOODS } from '../lib/neko-gaze'
import { useMoodStyle } from '../lib/neko-style'
import { NEKO_NAME, NO_LOOK, type NekoLook } from '../lib/neko'
import { REFERENCE_ANCHORS, SLOT_ANCHOR } from '../lib/neko-skin'
import { faceFor, useNekoSkin } from '../lib/neko-skins'
import { visibleAccessories } from '../lib/neko-accessories'
import { AngerMark, Glasses, HandMouse, Headphones, SweatDrop } from './neko-gear'
import { AnchorShift, NekoShapes } from './neko-shapes'

interface MascotProps {
  mood: Mood
  /** acessórios (óculos, fone, mouse); as sombras ficam no componente Neko */
  look?: NekoLook
  size?: number
  className?: string
  style?: CSSProperties
  /** false = sem animação em loop (notch fechado): só pisca de vez em quando, para não gastar CPU/GPU */
  animated?: boolean
  /** cópia esmaecida atrás do Neko (sessão em paralelo): sem brilho, sem piscar, sem sombra no chão */
  ghost?: boolean
  /** sem enfeites: pendurado e sentado (a região da janela cortaria o que passa da caixa) */
  bare?: boolean
  /** Neko de prévia dos Ajustes: o "Ver os gestos" toca nele mesmo com o painel aberto */
  preview?: boolean
  /** Neko da tela (faixa e dock): os olhos seguem o mouse; nunca nas prévias nem nas listas de bichos */
  lively?: boolean
}

// Piscada controlada por JS: dois desenhos por piscada (fecha, 150 ms depois abre), sem transição no CSS
function useBlink(enabled: boolean) {
  const [blinking, setBlinking] = useState(false)
  useEffect(() => {
    if (!enabled) return
    let timer: number
    const loop = () => {
      timer = window.setTimeout(() => {
        setBlinking(true)
        timer = window.setTimeout(() => {
          setBlinking(false)
          loop()
        }, 150)
      }, 3500 + Math.random() * 3500)
    }
    loop()
    return () => window.clearTimeout(timer)
  }, [enabled])
  return blinking
}

// Neko, o mascote do notch: o bicho escolhido (lib/neko-skins.ts) desenhado pelas formas dele, contorno e olhos na cor do humor
// Animações em CSS (index.css): flutuar, varrer (focado), inclinar (curioso), pular (feliz), zzz (sono)
export function Mascot({ mood, look = NO_LOOK, size = 64, className, style, animated = true, ghost = false, bare = false, preview = false, lively = false }: MascotProps) {
  const blinking = useBlink(!ghost && mood !== 'working') // o humor focado não usa os olhos que piscam
  const id = useId().replace(/:/g, '')
  const { color } = useMoodStyle(mood)
  const { skin, accessories } = useNekoSkin()
  const bodyGradient = `body-${id}`
  const glow = `glow-${id}`
  const bodyFill = `url(#${bodyGradient})`
  const anchors = skin.anchors
  // enfeites: nunca nas sombras nem no pendurado/sentado; o indicador do mesmo lugar vence
  const shown = ghost || bare ? [] : visibleAccessories(accessories, look)

  // Gestos (hooks/use-neko-gesture.ts): só onde não há animação em loop; a amplitude cabe na caixa 2..62 e em 2 px
  const svgRef = useRef<SVGSVGElement>(null)
  const ears = useMemo(() => earPivot(skin), [skin])
  // o fone à vista faz o Neko balançar com a música
  const gesture = useNekoGesture({ mood, glasses: look.glasses, enabled: !animated && !ghost, target: svgRef, ears, music: look.headphones, preview, hand: look.mouse })
  const gestureStyle = gesture ? gestureVars(fitGesture(drawnBox(skin, mood, shown), size), ears) : undefined

  // Olhos seguindo o mouse (hooks/use-neko-gaze.ts): atrás de lente (óculos ou enfeite no rosto) andam menos
  const tracking = lively && !ghost
  useNekoGaze({ target: svgRef, enabled: tracking, glasses: look.glasses || shown.some((a) => a.slot === 'face'), crisp: skin.crisp === true })

  const motionClass = !animated || ghost
    ? ''
    : mood === 'done' ? 'mascot-hop' : mood === 'waiting' ? 'mascot-tilt' : mood === 'sleepy' || mood === 'limit' ? 'mascot-breathe' : 'mascot-float'

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      style={{ overflow: 'visible', ...style }}
      shapeRendering={skin.crisp ? 'crispEdges' : undefined}
      aria-label={ghost ? undefined : `${NEKO_NAME}: ${MOODS[mood].label}`}
      aria-hidden={ghost || undefined}
      role={ghost ? undefined : 'img'}
    >
      <defs>
        <linearGradient id={bodyGradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={skin.gradient[0]} />
          <stop offset="1" stopColor={skin.gradient[1]} />
        </linearGradient>
        <filter id={glow} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* sombra no chão */}
      {!ghost && <ellipse cx="32" cy="60" rx="16" ry="2.4" fill="#000" opacity="0.35" className="mascot-shadow" />}

      {/* gesto (uma vez só) no lugar da animação em loop: os dois nunca vêm juntos (gesto só sem animated) */}
      <g className={gesture ? `neko-gesture-${gesture}` : motionClass} style={gestureStyle}>
        {look.headphones && <Headphones color={color} anchors={anchors} />}
        {/* corpo do bicho (orelhas, corpo, reflexo) */}
        <NekoShapes shapes={skin.body} color={color} bodyFill={bodyFill} />

        {/* bochechas */}
        {(mood === 'done' || mood === 'waiting') && <NekoShapes shapes={skin.cheeks} color={color} bodyFill={bodyFill} />}

        {/* rosto: troca com animação curta quando o humor muda */}
        <g className="neko-face">
          <g key={mood} className="mascot-swap" filter={ghost ? undefined : `url(#${glow})`}>
            <Face mood={mood} color={color} bodyFill={bodyFill} animated={animated && !ghost} blinking={blinking} tracking={tracking} />
          </g>
        </g>

        {shown.map((a) => (
          <AnchorShift key={a.id} from={REFERENCE_ANCHORS} to={anchors} name={SLOT_ANCHOR[a.slot]}>
            <NekoShapes shapes={a.shapes} color={color} bodyFill={bodyFill} />
          </AnchorShift>
        ))}

        {look.glasses && <g className="neko-glasses"><Glasses anchors={anchors} /></g>}
        {look.mouse && !ghost && <HandMouse color={color} bodyFill={bodyFill} anchors={anchors} />}
        {mood === 'limit' && !ghost && <AngerMark color={color} anchors={anchors} />}
        {mood === 'tired' && !ghost && <SweatDrop anchors={anchors} />}
      </g>

      {/* "!" do Curioso: só durante a inclinação (no pendurado ficaria de cabeça pra baixo) */}
      {gesture === 'tilt' && !bare && <WaitMark color={color} />}

      {/* patinha do aceno: por cima de tudo (do fone também), só durante o gesto; pendurado e sentado acenam igual */}
      {gesture === 'wave' && <WavePaw color={color} bodyFill={bodyFill} crisp={skin.crisp === true} />}

      {/* "Zzz" do cochilo: o Z girado meia-volta continua um Z, então vale também no pendurado (de cabeça pra baixo) */}
      {gesture === 'snooze' && <SnoozeZs color={color} />}

      {mood === 'sleepy' && animated && (
        <g fill={color} fontFamily="Segoe UI Variable Display, Segoe UI, sans-serif" fontWeight="700">
          <text x="50" y="16" fontSize="9" className="mascot-z">z</text>
          <text x="56" y="8" fontSize="7" className="mascot-z mascot-z-late">z</text>
        </g>
      )}
    </svg>
  )
}

// "!" no canto de cima à esquerda (longe do boné e da antena), com contorno escuro para aparecer em cima da orelha; caixa 4,7..8,3 × 2,6..16,1
function WaitMark({ color }: { color: string }) {
  return (
    <g className="neko-gesture-mark" strokeLinecap="round">
      <path d="M6.5 4.4 L6.5 10.2" stroke="#17151F" strokeWidth="3.6" />
      <path d="M6.5 4.4 L6.5 10.2" stroke={color} strokeWidth="2" />
      <circle cx="6.5" cy="14.2" r="1.35" fill={color} stroke="#17151F" strokeWidth="1.1" />
    </g>
  )
}

// Patinha do aceno: cápsula ao lado da cabeça, à direita e acima dos olhos, na cor do corpo e contorno na cor do humor; gira em volta do pé duas idas e voltas
// (no pixel art anda para os lados) e entra e sai por opacity (styles/neko-gestures.css)
function WavePaw({ color, bodyFill, crisp }: { color: string; bodyFill: string; crisp: boolean }) {
  const { cx, top, bottom, w, sw } = WAVE_PAW
  return (
    <g className="neko-gesture-paw" style={waveVars(crisp)}>
      <rect x={cx - w / 2} y={top} width={w} height={bottom - top} rx={crisp ? 2 : w / 2} fill={bodyFill} stroke={color} strokeWidth={sw} />
    </g>
  )
}

// Três "Z" no canto de cima à direita (dentro da caixa 2..62), com contorno escuro para aparecer em cima da orelha; surgem um depois do
// outro, sobem um pouco e somem em opacity (styles/neko-gestures.css)
function SnoozeZs({ color }: { color: string }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {SNOOZE_Z.map((z, i) => (
        <g key={i} className="neko-gesture-z">
          <path d={snoozePath(z)} stroke="#17151F" strokeWidth={SNOOZE_STROKE.outline} />
          <path d={snoozePath(z)} stroke={color} strokeWidth={SNOOZE_STROKE.ink} />
        </g>
      ))}
    </g>
  )
}

interface FaceProps {
  mood: Mood
  color: string
  bodyFill: string
  animated: boolean
  blinking: boolean
  /** os olhos entram no grupo .neko-gaze, que segue o mouse (só nos humores de olho aberto) */
  tracking: boolean
}

// Rosto do humor, vindo do bicho: os olhos piscam (no Focado varrem, só animado); o resto não pisca
function Face({ mood, color, bodyFill, animated, blinking, tracking }: FaceProps) {
  const { skin } = useNekoSkin()
  const { face, offset } = faceFor(skin, mood)
  const blink = { transform: blinking ? 'scaleY(0.12)' : 'scaleY(1)' }
  const eyes = face.eyes.length > 0 && (
    mood === 'working'
      ? <g className={animated ? 'mascot-scan' : undefined}><NekoShapes shapes={face.eyes} color={color} bodyFill={bodyFill} /></g>
      : <g className="mascot-eyes" style={blink}><NekoShapes shapes={face.eyes} color={color} bodyFill={bodyFill} /></g>
  )
  const content = (
    <>
      {eyes && tracking && GAZE_MOODS.has(mood) ? <g className="neko-gaze">{eyes}</g> : eyes}
      <NekoShapes shapes={face.rest} color={color} bodyFill={bodyFill} />
    </>
  )
  return offset[0] || offset[1] ? <g transform={`translate(${offset[0]} ${offset[1]})`}>{content}</g> : content
}

// Exibição dinâmica sem nada acontecendo: mascote pequenininho pendurado de cabeça para baixo, espiando do topo da tela
// Entra descendo com um balanço curto (só na entrada: parado não gera quadros)
export function HangingMascot({ mood }: { mood: Mood }) {
  // (sem acessórios: só aparece com o Claude parado)
  return (
    <motion.div
      className="absolute top-0 left-1/2 -ml-[13px]"
      style={{ transformOrigin: '50% 0%' }}
      initial={{ y: -20, rotate: 16 }}
      animate={{ y: 0, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 240, damping: 8, mass: 0.6 }}
    >
      <Mascot mood={mood} size={26} animated={false} bare className="-mt-[5px] block rotate-180" />
    </motion.div>
  )
}

// Exibição dinâmica no modo dock: o Neko sentado na borda de baixo, sem fundo (a cor do humor mostra o que o Claude está fazendo)
// Entra subindo com um balanço curto (só na entrada: parado não gera quadros)
export function SittingMascot({ mood }: { mood: Mood }) {
  return (
    <motion.div
      className="absolute left-1/2 -ml-[13px]"
      style={{ bottom: -2, transformOrigin: '50% 100%' }}
      initial={{ y: 16, scaleY: 0.9 }}
      animate={{ y: 0, scaleY: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 10, mass: 0.6 }}
    >
      <Mascot mood={mood} size={26} animated={false} bare className="block" />
    </motion.div>
  )
}
