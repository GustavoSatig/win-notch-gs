// Vidro fosco: o papel de parede da tela, pequeno e esticado (já desfoca), por baixo do fundo do Estilo com um pouco de transparência.
// Funções puras: rodam também no node --test (tools/testes/vidro.test.mjs). Sem `filter` nem `backdrop-filter`: a tela é de 240 Hz
import type { GlassLevel } from './look'

export type { GlassLevel }

/**
 * Opacidade do fundo do Estilo por cima da imagem. Abaixo de 0,78 um papel de parede branco clareia demais o fundo e o texto branco perde contraste:
 * com o fundo mais claro que o Estilo permite (MAX_BACKGROUND_L) ele fica em 5,0; a 0,5 já cairia de 4,5 (tools/testes/vidro.test.mjs mede todos os fundos)
 */
export const GLASS_ALPHA: Record<Exclude<GlassLevel, 'off'>, number> = { soft: 0.86, strong: 0.78 }

/** Opacidade com papel de parede escuro: escuro por baixo não tira contraste do texto, então deixa passar bem mais */
export const GLASS_ALPHA_DARK: Record<Exclude<GlassLevel, 'off'>, number> = { soft: 0.55, strong: 0.3 }

/** Luminância (0 a 1) do ponto mais claro atrás da superfície: até DARK vale o vidro de papel escuro; de BRIGHT para cima, o de papel claro; no meio, proporcional */
export const GLASS_DARK_LUM = 0.05
export const GLASS_BRIGHT_LUM = 0.3

/** O papel de parede medido: a imagem pequena que o host mandou, em pontos */
export interface WallpaperTone {
  cols: number
  rows: number
  /** RGBA de cada ponto, linha a linha (o getImageData do canvas) */
  data: ArrayLike<number>
}

/** O que está atrás da superfície: a luminância do ponto mais claro e a cor média da faixa de cima (as curvas do topo casam com ela) */
export interface GlassBackdrop {
  brightest: number
  top: string
}

const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** Retângulo da superfície dentro da janela (px de CSS) */
export function surfaceRect(anchor: GlassAnchor, size: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  return { x: anchor.cx - size.w / 2, y: anchor.edge === 'top' ? anchor.at : anchor.winH - anchor.at - size.h, w: size.w, h: size.h }
}

/** Mede só o pedaço do papel de parede atrás da superfície: a janela é bem maior que ela (com um ponto de folga: a imagem é esticada e as cores vizinhas se misturam) */
export function backdropOf(tone: WallpaperTone, geo: WallpaperGeometry, rect: { x: number; y: number; w: number; h: number }): GlassBackdrop {
  const clamp = (v: number, max: number) => Math.min(max - 1, Math.max(0, v))
  const x0 = clamp(Math.floor(((geo.x + rect.x) / geo.w) * tone.cols) - 1, tone.cols)
  const x1 = clamp(Math.ceil(((geo.x + rect.x + rect.w) / geo.w) * tone.cols) + 1, tone.cols)
  const y0 = clamp(Math.floor(((geo.y + rect.y) / geo.h) * tone.rows) - 1, tone.rows)
  const y1 = clamp(Math.ceil(((geo.y + rect.y + rect.h) / geo.h) * tone.rows) + 1, tone.rows)
  let brightest = 0
  const sum = [0, 0, 0]
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * tone.cols + x) * 4
      const [r, g, b] = [tone.data[i], tone.data[i + 1], tone.data[i + 2]]
      brightest = Math.max(brightest, 0.2126 * linear(r / 255) + 0.7152 * linear(g / 255) + 0.0722 * linear(b / 255))
      if (y === y0) {
        sum[0] += r
        sum[1] += g
        sum[2] += b
      }
    }
  }
  const n = x1 - x0 + 1
  return { brightest, top: `rgb(${sum.map((s) => Math.round(s / n)).join(' ')})` }
}

/** 0 = papel escuro, 1 = papel claro. Sem medida conta como claro (o caso seguro para o texto) */
function brightness(brightest: number | null): number {
  if (brightest === null) return 1
  return Math.min(1, Math.max(0, (brightest - GLASS_DARK_LUM) / (GLASS_BRIGHT_LUM - GLASS_DARK_LUM)))
}

/** Opacidade do fundo para o que está atrás da superfície */
export function glassAlpha(level: Exclude<GlassLevel, 'off'>, brightest: number | null): number {
  const dark = GLASS_ALPHA_DARK[level]
  return Math.round((dark + (GLASS_ALPHA[level] - dark) * brightness(brightest)) * 100) / 100
}

/** Força do reflexo (0 a 1): inteiro no papel escuro, que sozinho quase não aparece; some no claro, que já mostra o vidro e não pode clarear mais */
export function glassShine(brightest: number | null): number {
  return Math.round((1 - brightness(brightest)) * 100) / 100
}

/** Opacidade do branco no topo do reflexo, o ponto mais claro dele (styles/glass.css usa o mesmo número) */
export const GLASS_SHINE_TOP = 0.1

/** Contraste mínimo do texto branco sobre o fundo com vidro, medido com papel de parede branco (o pior caso) */
export const GLASS_MIN_CONTRAST = 4.5

/** Papel de parede que o host mandou: tamanho da tela e canto da janela do notch dentro dela, em px de CSS; `dock` = o canto da janela do dock de "Os dois" */
export interface WallpaperGeometry {
  w: number
  h: number
  x: number
  y: number
}

/** Onde a imagem fica dentro de uma superfície: o centro dela na janela e a ponta (de cima ou de baixo) em px de distância da borda da janela */
export interface GlassAnchor {
  /** centro horizontal da superfície na janela (px de CSS) */
  cx: number
  /** superfície presa na borda de cima ou na de baixo da janela (a que não se mexe quando ela cresce) */
  edge: 'top' | 'bottom'
  /** distância da borda dela até a borda da janela */
  at: number
  /** altura da janela (px de CSS) */
  winH: number
}

/**
 * Posição da imagem DENTRO da superfície, para ela ficar parada na tela: `left` é medido do centro da superfície (que cresce para os dois lados),
 * `top` da borda de cima ou `bottom` da de baixo, conforme a superfície está presa. Nada depende do tamanho dela, então crescer não escorrega a imagem
 */
export function glassOffsets(anchor: GlassAnchor, geo: WallpaperGeometry): { marginLeft: number; top?: number; bottom?: number } {
  const marginLeft = -(geo.x + anchor.cx)
  if (anchor.edge === 'top') return { marginLeft, top: -(geo.y + anchor.at) }
  return { marginLeft, bottom: anchor.winH - anchor.at - geo.h + geo.y }
}
