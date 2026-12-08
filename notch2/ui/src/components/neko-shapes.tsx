import type { ReactNode } from 'react'
import { BLUSH_OPACITY, PAINT_COLORS, type Anchors, type AnchorName, type Paint, type SkinShape } from '../lib/neko-skin'

// Renderizador único do Neko: transforma as formas do bicho (lib/neko-skin.ts) em elementos SVG.
// Só os campos conhecidos viram atributos (nada de SVG cru, href ou style vindos do bicho).

interface PaintContext {
  /** cor do humor (tokens mood e blush) */
  color: string
  /** preenchimento do degradê do corpo (token body): url(#id) */
  bodyFill: string
}

function paint(p: Paint | undefined, ctx: PaintContext): string {
  if (p === undefined || p === 'none') return 'none'
  if (p === 'body') return ctx.bodyFill
  if (p === 'mood' || p === 'blush') return ctx.color
  if (p === 'ink' || p === 'light' || p === 'dark') return PAINT_COLORS[p]
  return p
}

// Uma forma; fill que falta = sem preenchimento
function Shape({ s, ctx }: { s: SkinShape; ctx: PaintContext }) {
  const props = {
    fill: paint(s.fill, ctx),
    fillOpacity: s.fill === 'blush' ? BLUSH_OPACITY : undefined,
    stroke: s.stroke === undefined ? undefined : paint(s.stroke, ctx),
    strokeWidth: s.sw,
    strokeOpacity: s.stroke === 'blush' ? BLUSH_OPACITY * (s.strokeOpacity ?? 1) : s.strokeOpacity,
    strokeLinecap: s.cap,
    strokeLinejoin: s.join,
    opacity: s.opacity,
    transform: s.rotate ? `rotate(${s.rotate.join(' ')})` : undefined,
    'data-neko-part': s.part,
  }
  switch (s.el) {
    case 'rect':
      return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} ry={s.ry} {...props} />
    case 'circle':
      return <circle cx={s.cx} cy={s.cy} r={s.r} {...props} />
    case 'ellipse':
      return <ellipse cx={s.cx} cy={s.cy} rx={s.rx} ry={s.ry} {...props} />
    case 'path':
      return <path d={s.d} {...props} />
  }
}

const MIRROR = 'translate(64 0) scale(-1 1)'

// Forma só com preenchimento blush (bochecha): vai para a camada de 22% (sobreposição não escurece)
const isBlushOnly = (s: SkinShape) => s.fill === 'blush' && s.stroke === undefined && !s.mirror

/**
 * Desenha as formas na ordem. Formas espelhadas seguidas: todas de um lado num grupo, depois o grupo espelhado.
 * Formas blush seguidas: um grupo com opacidade 0,22, cada uma na cor do humor
 */
export function NekoShapes({ shapes, color, bodyFill }: { shapes: SkinShape[] | undefined } & PaintContext) {
  if (!shapes?.length) return null
  const ctx = { color, bodyFill }
  const out: ReactNode[] = []
  let i = 0
  while (i < shapes.length) {
    if (isBlushOnly(shapes[i])) {
      let j = i
      while (j < shapes.length && isBlushOnly(shapes[j])) j++
      out.push(
        <g key={`b${i}`} opacity={BLUSH_OPACITY}>
          {shapes.slice(i, j).map((s, k) => <Shape key={k} s={{ ...s, fill: 'mood' }} ctx={ctx} />)}
        </g>,
      )
      i = j
    } else if (shapes[i].mirror) {
      let j = i
      while (j < shapes.length && shapes[j].mirror) j++
      const run = shapes.slice(i, j)
      for (const mirrored of [false, true]) {
        out.push(
          <g key={`m${i}-${mirrored}`} transform={mirrored ? MIRROR : undefined}>
            {run.map((s, k) => <Shape key={k} s={s} ctx={ctx} />)}
          </g>,
        )
      }
      i = j
    } else {
      out.push(<Shape key={i} s={shapes[i]} ctx={ctx} />)
      i++
    }
  }
  return <>{out}</>
}

/** Desloca o que vai dentro da âncora do Neko para a âncora do bicho (sem deslocamento, sem grupo) */
export function AnchorShift({ from, to, name, children }: { from: Anchors; to: Anchors; name: AnchorName; children: ReactNode }) {
  const dx = to[name][0] - from[name][0]
  const dy = to[name][1] - from[name][1]
  if (!dx && !dy) return <>{children}</>
  return <g transform={`translate(${dx} ${dy})`}>{children}</g>
}
