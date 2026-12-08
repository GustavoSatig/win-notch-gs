import { AnchorShift } from './neko-shapes'
import { REFERENCE_ANCHORS, type Anchors } from '../lib/neko-skin'

// Indicadores do Neko (o que os agentes estão fazendo), desenhados no mesmo SVG do mascote (viewBox 64x64)
// Desenhados nas âncoras do Neko; com outro bicho, levados até as âncoras dele (anchors)
// Cada um entra com a animação curta mascot-swap (uma vez só, sem loop)

const FRAME = '#ECEAF8' // armação dos óculos e mouse: claro para aparecer no fundo escuro
const DARK = '#17151F' // fone

// Óculos redondos na frente dos olhos: Claude trabalhando
export function Glasses({ anchors = REFERENCE_ANCHORS }: { anchors?: Anchors }) {
  return (
    <AnchorShift from={REFERENCE_ANCHORS} to={anchors} name="eyes">
      <g className="mascot-swap" fill="none" stroke={FRAME} strokeWidth="1.7" strokeLinecap="round">
        <circle cx="23.7" cy="37.2" r="6.9" fill="#fff" fillOpacity="0.07" />
        <circle cx="40.3" cy="37.2" r="6.9" fill="#fff" fillOpacity="0.07" />
        <path d="M30.6 36.2 Q32 34.6 33.4 36.2" />
        <path d="M16.8 35.6 L8.6 32.6" />
        <path d="M47.2 35.6 L55.4 32.6" />
        {/* reflexo */}
        <path d="M19.6 34.6 Q20.6 32.4 22.8 31.7" strokeWidth="1.1" strokeOpacity="0.55" />
      </g>
    </AnchorShift>
  )
}

// Fone de ouvido (arco por cima da cabeça + conchas nas laterais): agente rodando com música tocando
export function Headphones({ color, anchors = REFERENCE_ANCHORS }: { color: string; anchors?: Anchors }) {
  return (
    <AnchorShift from={REFERENCE_ANCHORS} to={anchors} name="head">
      <g className="mascot-swap">
        <path d="M8.5 31 C6 5.5 58 5.5 55.5 31" fill="none" stroke={DARK} strokeWidth="4" strokeLinecap="round" />
        <path d="M8.5 31 C6 5.5 58 5.5 55.5 31" fill="none" stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.9" />
        <rect x="2.2" y="28.5" width="9" height="16" rx="4.2" fill={DARK} stroke={color} strokeWidth="1.3" />
        <rect x="52.8" y="28.5" width="9" height="16" rx="4.2" fill={DARK} stroke={color} strokeWidth="1.3" />
        <rect x="4.6" y="32" width="2.2" height="9" rx="1.1" fill={color} opacity="0.7" />
        <rect x="57.2" y="32" width="2.2" height="9" rx="1.1" fill={color} opacity="0.7" />
      </g>
    </AnchorShift>
  )
}

// Mouse na patinha (canto de baixo à direita): agente usando o computador ou o navegador
export function HandMouse({ color, bodyFill, anchors = REFERENCE_ANCHORS }: { color: string; bodyFill: string; anchors?: Anchors }) {
  return (
    <AnchorShift from={REFERENCE_ANCHORS} to={anchors} name="hand">
      <g className="mascot-swap">
        {/* fio */}
        <path d="M57 43.5 C57 38 62.5 38.5 63 33" fill="none" stroke={FRAME} strokeWidth="1.1" strokeLinecap="round" strokeOpacity="0.8" />
        {/* mouse */}
        <rect x="50.5" y="43.5" width="13" height="18" rx="6.5" fill={FRAME} stroke="#2C2944" strokeWidth="1" />
        <path d="M57 43.5 L57 50.5 M50.8 50.5 L63.2 50.5" stroke="#2C2944" strokeWidth="1" />
        <rect x="56" y="45.4" width="2" height="3.4" rx="1" fill={color} />
        {/* patinha segurando */}
        <ellipse cx="53.5" cy="55.5" rx="5" ry="4" fill={bodyFill} stroke={color} strokeWidth="1.3" />
      </g>
    </AnchorShift>
  )
}

// Sinal de bravo (💢) acima da orelha direita: limite de uso acabou
export function AngerMark({ color, anchors = REFERENCE_ANCHORS }: { color: string; anchors?: Anchors }) {
  return (
    <AnchorShift from={REFERENCE_ANCHORS} to={anchors} name="head">
      <g className="mascot-swap" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
        <path d="M54.5 2 Q57 5 54.5 8" />
        <path d="M63.5 2 Q61 5 63.5 8" />
        <path d="M55.5 1 Q59 3.5 62.5 1" />
        <path d="M55.5 9 Q59 6.5 62.5 9" />
      </g>
    </AnchorShift>
  )
}

// Gota de suor do lado esquerdo da cabeça: perto do limite de uso
export function SweatDrop({ anchors = REFERENCE_ANCHORS }: { anchors?: Anchors }) {
  return (
    <AnchorShift from={REFERENCE_ANCHORS} to={anchors} name="head">
      <path className="mascot-swap" d="M4.5 15 Q1 21 4.5 23 Q8 21 4.5 15 Z" fill="#7DD3FC" opacity="0.9" />
    </AnchorShift>
  )
}
