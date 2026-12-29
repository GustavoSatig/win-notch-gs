// Altura da aba Controle (PC) e regras de arrumação que dependem da quantidade de itens: funções puras, sem React.
// O painel abre para baixo na altura do que está à mostra (a coluna mais alta); a altura NÃO é medida no DOM (os itens crescem com a sobra e a medida entraria em laço).
// As medidas dos itens ficam todas aqui, num lugar só (as classes do CSS usam os mesmos números)

/** Altura cheia do painel (a mesma de `TALL` em panel-size.ts) e a mínima: com a aba quase vazia ainda cabem as abas e o aviso */
export const CONTROL_FULL = 350
export const CONTROL_MIN = 236
/** Espaço útil dos cartões (sem o padding de 10 px de cima e de baixo) quando o painel está cheio (350 px): 262 (os cartões têm 282; fora deles ficam 68 px: abas, margens). A altura do painel é esta de referência trocada pelo conteúdo */
export const CARD_INNER_FULL = 262

/** Altura mínima e máxima de cada item que cresce com a sobra (px): a mínima é a medida de sempre */
export const GROW = {
  tile: { min: 44, max: 64 },
  pill: { min: 30, max: 40 },
  stat: { min: 19, max: 34 },
} as const

const SLIDER_H = 28
const SLIDER_GAP = 6
const TILE_GAP = 8
const PILL_GAP = 8
/** título de grupo (10 px de letra + 2 de respiro + 2 de margem) */
export const TITLE_H = 14
const TOOL_H = 32
const POWER_H = 32
/** vão entre fileiras de números e entre os grupos da coluna da direita (GAP = 4) */
const STAT_GAP = 4
export const RIGHT_GAP = 4
/** vão entre os grupos da coluna da esquerda: com as "Conexões" 6, sem elas 8 */
export const leftGap = (canQuick: boolean): number => (canQuick ? 6 : 8)

/** Uma pilha de `n` itens de altura `h` com vão `gap` entre eles */
const stack = (n: number, h: number, gap: number): number => (n > 0 ? n * h + (n - 1) * gap : 0)

/** O que a coluna da esquerda mostra: sliders (0 a 2), fileiras de blocos (já com a conexão única que subiu), fileiras de pílulas do grupo "Conexões" (0 = sem o grupo) */
export interface LeftContent {
  sliders: number
  tileRows: number
  pillRows: number
  /** há a capacidade quickSettings (muda o vão entre os grupos da esquerda) */
  canQuick: boolean
}

/** O que a coluna da direita mostra: energia, células de número (CPU, RAM, GPU e VRAM em duas, Bateria, acessórios, celular) e os grupos Telas e Windows */
export interface RightContent {
  power: boolean
  statCells: number
  screens: boolean
  windows: boolean
}

/** O que está à mostra na aba Controle (PC, fora da edição) */
export type ControlContent = LeftContent & RightContent

/** Altura de cada grupo da coluna da esquerda, de cima para baixo (só os que existem) */
export function leftGroups(c: LeftContent): number[] {
  const out: number[] = []
  if (c.sliders > 0) out.push(stack(c.sliders, SLIDER_H, SLIDER_GAP))
  if (c.tileRows > 0) out.push(stack(c.tileRows, GROW.tile.min, TILE_GAP))
  if (c.pillRows > 0) out.push(TITLE_H + stack(c.pillRows, GROW.pill.min, PILL_GAP))
  return out
}

/** Altura de cada grupo da coluna da direita, de cima para baixo (só os que existem) */
export function rightGroups(c: RightContent): number[] {
  const out: number[] = []
  if (c.power) out.push(TITLE_H + POWER_H)
  if (c.statCells > 0) out.push(stack(Math.ceil(c.statCells / 2), GROW.stat.min, STAT_GAP))
  if (c.screens) out.push(TITLE_H + TOOL_H)
  if (c.windows) out.push(TITLE_H + TOOL_H)
  return out
}

const total = (groups: number[], gap: number): number => groups.reduce((sum, h) => sum + h, 0) + Math.max(0, groups.length - 1) * gap

/** Altura do conteúdo da coluna da esquerda (px) */
export const leftHeight = (c: LeftContent): number => total(leftGroups(c), leftGap(c.canQuick))

/** Altura do conteúdo da coluna da direita (px) */
export const rightHeight = (c: RightContent): number => total(rightGroups(c), RIGHT_GAP)

/** Altura do conteúdo: a da coluna mais alta */
export const controlInnerHeight = (c: ControlContent): number => Math.max(leftHeight(c), rightHeight(c))

/**
 * O conteúdo com tudo à mostra no PC (energia 46 + números em 3 fileiras 65 + Telas 46 + Windows 46 + 3 vãos de 4 = 215 px, a coluna da direita; a da esquerda é menor).
 * O painel cheio (350) tem 262 de espaço útil: com tudo à mostra sobram 47 px, que os itens usam crescendo (como hoje, em que as colunas se espalhavam). Com tudo à mostra o painel continua em 350
 */
export const FULL_CONTENT = 215

/**
 * Altura do painel para um conteúdo de `inner` px (sem o teto da janela, que o `panelHeight` aplica): a do conteúdo, entre a mínima e a cheia.
 * Com o conteúdo cheio (`FULL_CONTENT` ou mais) é a cheia: tudo à mostra fica como sempre foi, e esconder qualquer coisa já compacta
 */
export function heightForInner(inner: number): number {
  if (inner >= FULL_CONTENT) return CONTROL_FULL
  return Math.min(CONTROL_FULL, Math.max(CONTROL_MIN, CONTROL_FULL - CARD_INNER_FULL + inner))
}

/** Altura do painel na aba Controle com tudo isto à mostra */
export const controlPanelHeight = (c: ControlContent): number => heightForInner(controlInnerHeight(c))

/** Quantos blocos cabem numa conexão única que sobe para a grade (a pílula vira bloco): de 1 a 3 blocos já à mostra */
export const SOLO_MAX_TILES = 3

/**
 * Uma conexão só à mostra sobe para a grade dos blocos, como bloco (o título "Conexões" some). Só no PC e fora da edição (na edição o grupo
 * volta, com os escondidos à vista), e só com ao menos um bloco e no máximo três (a grade fica com até quatro)
 */
export function soloConnection(i: { remote: boolean; editing: boolean; tiles: number; pills: number }): boolean {
  return !i.remote && !i.editing && i.pills === 1 && i.tiles >= 1 && i.tiles <= SOLO_MAX_TILES
}

/** Grade dos blocos com a conexão que subiu: até três ficam numa fileira; quatro viram 2 × 2 (aí o tamanho largo é ignorado na tela, mas continua salvo) */
export function blockGrid(blocks: number): { cols: number; rows: number } {
  return blocks >= 4 ? { cols: 2, rows: 2 } : { cols: Math.max(1, blocks), rows: blocks > 0 ? 1 : 0 }
}

/** O número sozinho na última linha (quantidade ímpar de células) ocupa as duas colunas */
export const soloStat = (cells: number): boolean => cells > 0 && cells % 2 === 1
