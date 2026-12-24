// Vidro fosco: o papel de parede da tela, pequeno e esticado (já desfoca), por baixo do fundo do Estilo com um pouco de transparência.
// Funções puras: rodam também no node --test (tools/testes/vidro.test.mjs). Sem `filter` nem `backdrop-filter`: a tela é de 240 Hz
import type { GlassLevel } from './look'

export type { GlassLevel }

/**
 * Opacidade do fundo do Estilo por cima da imagem. Abaixo de 0,78 um papel de parede branco clareia demais o fundo e o texto branco perde contraste:
 * com o fundo mais claro que o Estilo permite (MAX_BACKGROUND_L) ele fica em 5,0; a 0,5 já cairia de 4,5 (tools/testes/vidro.test.mjs mede todos os fundos)
 */
export const GLASS_ALPHA: Record<Exclude<GlassLevel, 'off'>, number> = { soft: 0.86, strong: 0.78 }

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
