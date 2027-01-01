import { Mascot } from './mascot'
import { MOODS, type Mood } from '../lib/moods'
import { NEKO_NAME, type NekoLook } from '../lib/neko'

interface NekoProps {
  mood: Mood
  look: NekoLook
  size: number
  animated?: boolean
  className?: string
  /** dica ao passar o mouse (ex.: "Neko · Focado · 2 sessões trabalhando") */
  title?: string
  /** distância entre o Neko e cada sombra, em fração do tamanho */
  shadowStep?: number
  /** sombras avançam sobre o espaço à esquerda (padding do card), sem empurrar o texto */
  bleed?: boolean
  /** Neko da tela (faixa e dock): os olhos seguem o mouse (as sombras não) */
  lively?: boolean
}

const SHADOW_OPACITY = [0.5, 0.32, 0.18]

// Neko com as sombras: uma cópia esmaecida atrás (à esquerda) para cada sessão a mais trabalhando em paralelo
export function Neko({ mood, look, size, animated = true, className, title, shadowStep = 0.34, bleed = false, lively = false }: NekoProps) {
  const step = Math.round(size * shadowStep)
  const shadows = look.shadows
  const ghostLook = { ...look, mouse: false, headphones: false }
  return (
    <span
      className={`relative inline-flex shrink-0 transition-[padding] duration-300 ${className ?? ''}`}
      style={{ paddingLeft: shadows * step, marginLeft: bleed ? -shadows * step : undefined }}
      title={title ?? `${NEKO_NAME} · ${MOODS[mood].label}`}
    >
      {/* da mais longe (mais apagada) para a mais perto, para a mais perto ficar por cima */}
      {Array.from({ length: shadows }, (_, n) => shadows - 1 - n).map((i) => (
        <Mascot
          key={i}
          ghost
          mood={mood}
          look={ghostLook}
          size={size}
          animated={false}
          className="absolute top-0"
          style={{ left: (shadows - 1 - i) * step, opacity: SHADOW_OPACITY[i], filter: 'saturate(0.5)' }}
        />
      ))}
      <Mascot mood={mood} look={look} size={size} animated={animated} className="relative block" lively={lively} />
    </span>
  )
}
