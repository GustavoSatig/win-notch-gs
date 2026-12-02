import { useEffect, useId, useState } from 'react'
import { motion } from 'motion/react'
import { MOODS, type Mood } from '../lib/moods'

interface MascotProps {
  mood: Mood
  size?: number
  className?: string
  /** false = sem animação em loop (notch fechado): só pisca de vez em quando, para não gastar CPU/GPU */
  animated?: boolean
}

// Piscada controlada por JS: só gera quadros durante os ~150 ms da piscada
function useBlink() {
  const [blinking, setBlinking] = useState(false)
  useEffect(() => {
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
  }, [])
  return blinking
}

// Mascote do notch: corpinho escuro com orelhas, contorno e olhos brilhando na cor do humor
// Animações em CSS (index.css): flutuar, varrer (focado), inclinar (curioso), pular (feliz), zzz (sono)
export function Mascot({ mood, size = 64, className, animated = true }: MascotProps) {
  const blinking = useBlink()
  const id = useId().replace(/:/g, '')
  const color = MOODS[mood].color
  const bodyGradient = `body-${id}`
  const glow = `glow-${id}`

  const motionClass = !animated
    ? ''
    : mood === 'done' ? 'mascot-hop' : mood === 'waiting' ? 'mascot-tilt' : mood === 'sleepy' || mood === 'limit' ? 'mascot-breathe' : 'mascot-float'

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      className={className}
      style={{ overflow: 'visible' }}
      aria-label={`Mascote: ${MOODS[mood].label}`}
      role="img"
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
      <ellipse cx="32" cy="60" rx="16" ry="2.4" fill="#000" opacity="0.35" className="mascot-shadow" />

      <g className={motionClass}>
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
        <g key={mood} className="mascot-swap" filter={`url(#${glow})`}>
          <Face mood={mood} color={color} animated={animated} blinking={blinking} />
        </g>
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
    case 'limit':
      // Cansado (sem limite): olhos meio fechados e boquinha triste
      return (
        <g fill="none" stroke={color} strokeLinecap="round">
          <path d="M19.5 37.5 L27.5 37.5" strokeWidth="2.8" />
          <path d="M36.5 37.5 L44.5 37.5" strokeWidth="2.8" />
          <path d="M28.5 47 Q32 44 35.5 47" strokeWidth="2.2" />
        </g>
      )
  }
}

// Exibição dinâmica sem nada acontecendo: mascote pequenininho pendurado de cabeça para baixo, espiando do topo da tela
// Entra descendo com um balanço curto (só na entrada: parado não gera quadros)
export function HangingMascot({ mood }: { mood: Mood }) {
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