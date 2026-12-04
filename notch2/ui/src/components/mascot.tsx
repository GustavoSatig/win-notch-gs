import { useEffect, useId, useState, type CSSProperties } from 'react'
import { motion } from 'motion/react'
import { MOODS, type Mood } from '../lib/moods'
import { useMoodStyle } from '../lib/neko-style'
import { NEKO_NAME, NO_LOOK, type NekoLook } from '../lib/neko'
import { AngerMark, Glasses, HandMouse, Headphones, SweatDrop } from './neko-gear'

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
}

// Piscada controlada por JS: só gera quadros durante os ~150 ms da piscada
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

// Neko, o mascote do notch: corpinho escuro com orelhas, contorno e olhos brilhando na cor do humor
// Animações em CSS (index.css): flutuar, varrer (focado), inclinar (curioso), pular (feliz), zzz (sono)
export function Mascot({ mood, look = NO_LOOK, size = 64, className, style, animated = true, ghost = false }: MascotProps) {
  const blinking = useBlink(!ghost)
  const id = useId().replace(/:/g, '')
  const { color } = useMoodStyle(mood)
  const bodyGradient = `body-${id}`
  const glow = `glow-${id}`

  const motionClass = !animated || ghost
    ? ''
    : mood === 'done' ? 'mascot-hop' : mood === 'waiting' ? 'mascot-tilt' : mood === 'sleepy' || mood === 'limit' ? 'mascot-breathe' : 'mascot-float'

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      style={{ overflow: 'visible', ...style }}
      aria-label={ghost ? undefined : `${NEKO_NAME}: ${MOODS[mood].label}`}
      aria-hidden={ghost || undefined}
      role={ghost ? undefined : 'img'}
    >
      <defs>
        <linearGradient id={bodyGradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5A5488" />
          <stop offset="1" stopColor="#2C2944" />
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

      <g className={motionClass}>
        {look.headphones && <Headphones color={color} />}
        {/* orelhas */}
        {[false, true].map((mirrored) => (
          <g key={String(mirrored)} transform={mirrored ? 'translate(64 0) scale(-1 1)' : undefined}>
            <path
              d="M12.5 27 C10.5 19 10.8 12 12.8 8.6 C14.6 7.4 21.5 11.8 27.5 18 Z"
              fill={`url(#${bodyGradient})`}
              stroke={color}
              strokeOpacity="0.85"
              strokeWidth="1.3"
              strokeLinejoin="round"
            />
            <path d="M14.2 22 C13.4 17 13.6 13.4 14.6 11.6 C16.4 12.6 19.6 15 22.4 18 Z" fill={color} opacity="0.28" />
          </g>
        ))}

        {/* corpo */}
        <rect x="7.5" y="16" width="49" height="40" rx="17" fill={`url(#${bodyGradient})`} stroke={color} strokeOpacity="0.9" strokeWidth="1.5" />
        <ellipse cx="21" cy="22.5" rx="8" ry="2.6" fill="#fff" opacity="0.1" transform="rotate(-14 21 22.5)" />

        {/* bochechas */}
        {(mood === 'done' || mood === 'waiting') && (
          <g fill={color} opacity="0.22">
            <ellipse cx="15.5" cy="44" rx="3.6" ry="2.2" />
            <ellipse cx="48.5" cy="44" rx="3.6" ry="2.2" />
          </g>
        )}

        {/* rosto: troca com animação curta quando o humor muda */}
        <g key={mood} className="mascot-swap" filter={ghost ? undefined : `url(#${glow})`}>
          <Face mood={mood} color={color} animated={animated && !ghost} blinking={blinking} />
        </g>

        {look.glasses && <Glasses />}
        {look.mouse && !ghost && <HandMouse color={color} bodyFill={`url(#${bodyGradient})`} />}
        {mood === 'limit' && !ghost && <AngerMark color={color} />}
        {mood === 'tired' && !ghost && <SweatDrop />}
      </g>

      {mood === 'sleepy' && animated && (
        <g fill={color} fontFamily="Segoe UI Variable Display, Segoe UI, sans-serif" fontWeight="700">
          <text x="50" y="16" fontSize="9" className="mascot-z">z</text>
          <text x="56" y="8" fontSize="7" className="mascot-z mascot-z-late">z</text>
        </g>
      )}
    </svg>
  )
}

interface FaceProps {
  mood: Mood
  color: string
  animated: boolean
  blinking: boolean
}

function Face({ mood, color, animated, blinking }: FaceProps) {
  const blink = { transform: blinking ? 'scaleY(0.12)' : 'scaleY(1)' }
  switch (mood) {
    case 'idle':
      return (
        <g className="mascot-eyes" style={blink} fill={color}>
          <rect x="20.5" y="32" width="6.4" height="10" rx="3.2" />
          <rect x="37.1" y="32" width="6.4" height="10" rx="3.2" />
        </g>
      )
    case 'working':
      return (
        <g className={animated ? 'mascot-scan' : undefined} fill={color}>
          <rect x="19.5" y="35" width="8.5" height="4.6" rx="2.3" />
          <rect x="36" y="35" width="8.5" height="4.6" rx="2.3" />
        </g>
      )
    case 'waiting':
      return (
        <>
          <g className="mascot-eyes" style={blink}>
            <circle cx="23.5" cy="36.5" r="5" fill={color} />
            <circle cx="40.5" cy="36.5" r="5" fill={color} />
            <circle cx="25.3" cy="34.6" r="1.5" fill="#fff" opacity="0.9" />
            <circle cx="42.3" cy="34.6" r="1.5" fill="#fff" opacity="0.9" />
          </g>
          <ellipse cx="32" cy="46.5" rx="1.7" ry="2.1" fill={color} opacity="0.85" />
        </>
      )
    case 'done':
      return (
        <g fill="none" stroke={color} strokeLinecap="round" strokeWidth="3.2">
          <path d="M19.5 39 Q23.5 32 27.5 39" />
          <path d="M36.5 39 Q40.5 32 44.5 39" />
          <path d="M28.5 45 Q32 48.5 35.5 45" strokeWidth="2.2" />
        </g>
      )
    case 'sleepy':
      return (
        <g fill="none" stroke={color} strokeLinecap="round" strokeWidth="2.6">
          <path d="M19.5 37 Q23.5 40.5 27.5 37" />
          <path d="M36.5 37 Q40.5 40.5 44.5 37" />
        </g>
      )
    case 'tired':
      // Cansado (perto do limite): pálpebras caídas, olho pela metade e boca ondulada
      return (
        <>
          <g fill={color}>
            <path d="M19.8 36.5 L27.2 36.5 Q27 41.5 23.5 41.5 Q20 41.5 19.8 36.5 Z" />
            <path d="M36.8 36.5 L44.2 36.5 Q44 41.5 40.5 41.5 Q37 41.5 36.8 36.5 Z" />
          </g>
          <g fill="none" stroke={color} strokeLinecap="round">
            <path d="M19 35.5 L28 36.5" strokeWidth="2.2" />
            <path d="M45 35.5 L36 36.5" strokeWidth="2.2" />
            <path d="M28 47 Q30 45.4 32 47 Q34 48.6 36 47" strokeWidth="2" />
          </g>
        </>
      )
    case 'limit':
      // Bravo (limite acabou): sobrancelhas franzidas, olhos apertados e boca para baixo
      return (
        <>
          <g fill="none" stroke={color} strokeLinecap="round" strokeWidth="2.6">
            <path d="M18.5 30.5 L27.5 34" />
            <path d="M45.5 30.5 L36.5 34" />
            <path d="M27.5 48.5 Q32 43.5 36.5 48.5" strokeWidth="2.3" />
          </g>
          <g fill={color}>
            <rect x="20.5" y="36" width="6.4" height="5.2" rx="2.6" />
            <rect x="37.1" y="36" width="6.4" height="5.2" rx="2.6" />
          </g>
        </>
      )
  }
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
      <Mascot mood={mood} size={26} animated={false} className="-mt-[5px] block rotate-180" />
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
      <Mascot mood={mood} size={26} animated={false} className="block" />
    </motion.div>
  )
}
