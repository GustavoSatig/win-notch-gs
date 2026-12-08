import type { Mood } from './moods'

// Formato do bicho do Neko ("SVG por dados"): lista de formas simples desenhada por um renderizador único (components/neko-shapes.tsx).
// Nada de SVG cru: só os campos abaixo viram atributos. Bichos embutidos são objetos TS neste formato; pacote importado é o mesmo objeto em JSON.
// Este arquivo não depende de nenhum outro em tempo de execução (só import type): dá para testar com node direto.

export const SKIN_FORMAT = 1

/** Cor de uma forma: token ou #RRGGBB */
export type Paint = 'body' | 'mood' | 'ink' | 'light' | 'dark' | 'blush' | 'none' | string
/** Grupo que os gestos podem mexer */
export type SkinPart = 'ears' | 'body' | 'tail' | 'eyes' | 'mouth' | 'extra'

export interface SkinShape {
  el: 'path' | 'rect' | 'circle' | 'ellipse'
  d?: string
  x?: number
  y?: number
  w?: number
  h?: number
  r?: number
  rx?: number
  ry?: number
  cx?: number
  cy?: number
  fill?: Paint
  stroke?: Paint
  /** largura do traço (0,5 a 4) */
  sw?: number
  opacity?: number
  strokeOpacity?: number
  cap?: 'round'
  join?: 'round'
  /** graus, cx, cy */
  rotate?: [number, number, number]
  /** desenha também espelhado em x = 32 (formas espelhadas seguidas formam um grupo: todas de um lado, depois todas do outro) */
  mirror?: boolean
  part?: SkinPart
}

/** Rosto de um humor: eyes recebe a piscada e o "scan" (Focado); rest é desenhado depois, sem piscar */
export interface SkinFace {
  eyes: SkinShape[]
  rest?: SkinShape[]
}

export type AccessorySlot = 'head' | 'face' | 'neck'
export type AnchorName = 'eyes' | 'head' | 'neck' | 'hand'
export type Anchors = Record<AnchorName, [number, number]>

export interface NekoSkin {
  format: 1
  /** ^[a-z0-9-]{1,32}$ */
  id: string
  /** texto do seletor (pt) */
  name: string
  author?: string
  /** degradê do corpo (token body): de cima para baixo */
  gradient: [string, string]
  body: SkinShape[]
  /** bochechas: só nos humores Feliz e Curioso */
  cheeks?: SkinShape[]
  /** humor sem rosto aqui usa o rosto do Neko */
  faces?: Partial<Record<Mood, SkinFace>>
  /** onde ficam olhos, topo da cabeça, pescoço e pata (os indicadores e os enfeites se encaixam por elas) */
  anchors: Anchors
  /** pixel art: bordas sem suavização */
  crisp?: boolean
}

/** Enfeite (chapéu, laço...): desenhado nas âncoras do Neko e levado à âncora do bicho */
export interface NekoAccessory {
  format: 1
  id: string
  name: string
  slot: AccessorySlot
  shapes: SkinShape[]
}

/** Âncoras do Neko: referência dos indicadores e dos enfeites (deslocamento = âncora do bicho − esta) */
export const REFERENCE_ANCHORS: Anchors = { eyes: [32, 37], head: [32, 12], neck: [32, 52], hand: [53.5, 55.5] }

/** Âncora usada por cada encaixe de enfeite */
export const SLOT_ANCHOR: Record<AccessorySlot, AnchorName> = { head: 'head', face: 'eyes', neck: 'neck' }

/** Cores fixas dos tokens (body, mood e blush dependem do bicho e do humor) */
export const PAINT_COLORS = { ink: '#17151F', light: '#ECEAF8', dark: '#2C2944' } as const
/** Opacidade do token blush (cor do humor a 22%) */
export const BLUSH_OPACITY = 0.22

// ---------- Validação ----------

export const SKIN_LIMITS = { shapes: 120, min: 2, max: 62, path: 2000, swMin: 0.5, swMax: 4 } as const
const ID = /^[a-z0-9-]{1,32}$/
const HEX = /^#[0-9A-Fa-f]{6}$/
const PATH_CHARS = /^[MmLlHhVvCcSsQqTtAaZz0-9.,\s-]+$/
const TOKENS = ['body', 'mood', 'ink', 'light', 'dark', 'blush', 'none']
const ELEMENTS = ['path', 'rect', 'circle', 'ellipse']
const PARTS: SkinPart[] = ['ears', 'body', 'tail', 'eyes', 'mouth', 'extra']
const SLOTS: AccessorySlot[] = ['head', 'face', 'neck']
const ANCHORS: AnchorName[] = ['eyes', 'head', 'neck', 'hand']
const MOODS = ['idle', 'working', 'waiting', 'done', 'sleepy', 'tired', 'limit'] as const satisfies readonly Mood[]
const NAME_MAX = 40

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
export const isPaint = (v: unknown): v is Paint => typeof v === 'string' && (TOKENS.includes(v) || HEX.test(v))

const inBox = (n: number) => n >= SKIN_LIMITS.min && n <= SKIN_LIMITS.max

// Pontos absolutos de um caminho SVG (fim de cada trecho e pontos de controle); null = caminho mal formado
const PARAMS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
export function pathPoints(d: string): [number, number][] | null {
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)
  if (!tokens || !/^[Mm]$/.test(tokens[0])) return null
  const points: [number, number][] = []
  let x = 0, y = 0, sx = 0, sy = 0
  let i = 0
  while (i < tokens.length) {
    const cmd = tokens[i++]
    if (!/^[A-Za-z]$/.test(cmd)) return null
    const lower = cmd.toLowerCase()
    const n = PARAMS[lower]
    if (n === undefined) return null
    const rel = cmd === lower
    if (n === 0) { x = sx; y = sy; continue }
    let first = true
    do {
      const args: number[] = []
      for (let k = 0; k < n; k++) {
        const t = tokens[i++]
        if (t === undefined || /^[A-Za-z]$/.test(t)) return null
        args.push(Number(t))
      }
      const ox = rel ? x : 0, oy = rel ? y : 0
      if (lower === 'h') x = args[0] + ox
      else if (lower === 'v') y = args[0] + oy
      else if (lower === 'a') {
        if (args[0] > SKIN_LIMITS.max || args[1] > SKIN_LIMITS.max) return null
        x = args[5] + ox; y = args[6] + oy
      } else {
        for (let k = 0; k < n - 2; k += 2) points.push([args[k] + ox, args[k + 1] + oy])
        x = args[n - 2] + ox; y = args[n - 1] + oy
      }
      points.push([x, y])
      if (lower === 'm' && first) { sx = x; sy = y }
      first = false
    } while (i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]))
  }
  return points
}

// Caixa da forma (antes de girar) como cantos; o giro é aplicado depois
function shapeCorners(s: SkinShape): [number, number][] | null {
  if (s.el === 'rect') return [[s.x!, s.y!], [s.x! + s.w!, s.y!], [s.x!, s.y! + s.h!], [s.x! + s.w!, s.y! + s.h!]]
  if (s.el === 'circle') return [[s.cx! - s.r!, s.cy! - s.r!], [s.cx! + s.r!, s.cy! + s.r!], [s.cx! - s.r!, s.cy! + s.r!], [s.cx! + s.r!, s.cy! - s.r!]]
  if (s.el === 'ellipse') return [[s.cx! - s.rx!, s.cy! - s.ry!], [s.cx! + s.rx!, s.cy! + s.ry!], [s.cx! - s.rx!, s.cy! + s.ry!], [s.cx! + s.rx!, s.cy! - s.ry!]]
  return pathPoints(s.d!)
}

const REQUIRED: Record<SkinShape['el'], (keyof SkinShape)[]> = {
  rect: ['x', 'y', 'w', 'h'],
  circle: ['cx', 'cy', 'r'],
  ellipse: ['cx', 'cy', 'rx', 'ry'],
  path: [],
}
const NUMBERS: (keyof SkinShape)[] = ['x', 'y', 'w', 'h', 'r', 'rx', 'ry', 'cx', 'cy']

/** Valida uma forma e devolve uma cópia só com os campos conhecidos */
function parseShape(raw: unknown, where: string, errors: string[]): SkinShape | null {
  if (!isObj(raw)) { errors.push(`${where}: não é uma forma`); return null }
  const el = raw.el
  if (typeof el !== 'string' || !ELEMENTS.includes(el)) { errors.push(`${where}: tipo de forma inválido`); return null }
  const shape: SkinShape = { el: el as SkinShape['el'] }
  const before = errors.length
  for (const key of NUMBERS) {
    const v = raw[key]
    if (v === undefined) continue
    if (!isNum(v)) errors.push(`${where}: ${key} não é número`)
    else (shape as unknown as Record<string, number>)[key] = v
  }
  for (const key of REQUIRED[shape.el]) if (shape[key] === undefined) errors.push(`${where}: falta ${key}`)
  if ((shape.w !== undefined && shape.w <= 0) || (shape.h !== undefined && shape.h <= 0) || (shape.r !== undefined && shape.r <= 0)) errors.push(`${where}: tamanho tem que ser maior que zero`)
  if (shape.el === 'path') {
    const d = raw.d
    if (typeof d !== 'string' || !d.trim()) errors.push(`${where}: falta o caminho (d)`)
    else if (d.length > SKIN_LIMITS.path) errors.push(`${where}: caminho com mais de ${SKIN_LIMITS.path} caracteres`)
    else if (!PATH_CHARS.test(d)) errors.push(`${where}: caminho com caractere não permitido`)
    else if (!pathPoints(d)) errors.push(`${where}: caminho mal formado`)
    else shape.d = d
  }
  for (const key of ['fill', 'stroke'] as const) {
    const v = raw[key]
    if (v === undefined) continue
    if (!isPaint(v)) errors.push(`${where}: cor inválida em ${key}`)
    else shape[key] = v
  }
  if (raw.sw !== undefined) {
    if (!isNum(raw.sw) || raw.sw < SKIN_LIMITS.swMin || raw.sw > SKIN_LIMITS.swMax) errors.push(`${where}: largura do traço fora de ${SKIN_LIMITS.swMin}..${SKIN_LIMITS.swMax}`)
    else shape.sw = raw.sw
  }
  for (const key of ['opacity', 'strokeOpacity'] as const) {
    const v = raw[key]
    if (v === undefined) continue
    if (!isNum(v) || v < 0 || v > 1) errors.push(`${where}: ${key} fora de 0..1`)
    else shape[key] = v
  }
  for (const key of ['cap', 'join'] as const) {
    const v = raw[key]
    if (v === undefined) continue
    if (v !== 'round') errors.push(`${where}: ${key} só aceita "round"`)
    else shape[key] = v
  }
  if (raw.rotate !== undefined) {
    const r = raw.rotate
    if (!Array.isArray(r) || r.length !== 3 || !r.every(isNum)) errors.push(`${where}: rotate tem que ser [graus, cx, cy]`)
    else shape.rotate = [r[0], r[1], r[2]]
  }
  if (raw.mirror !== undefined) {
    if (typeof raw.mirror !== 'boolean') errors.push(`${where}: mirror tem que ser true ou false`)
    else if (raw.mirror) shape.mirror = true
  }
  if (raw.part !== undefined) {
    if (typeof raw.part !== 'string' || !PARTS.includes(raw.part as SkinPart)) errors.push(`${where}: part inválido`)
    else shape.part = raw.part as SkinPart
  }
  if (errors.length > before) return null
  // dentro da caixa 2..62 (depois de girar; o espelho em x = 32 continua dentro)
  const corners = shapeCorners(shape)
  if (!corners) { errors.push(`${where}: caminho mal formado`); return null }
  const [deg, ox, oy] = shape.rotate ?? [0, 0, 0]
  const rad = (deg * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad)
  for (const [px, py] of corners) {
    const x = deg ? ox + (px - ox) * cos - (py - oy) * sin : px
    const y = deg ? oy + (px - ox) * sin + (py - oy) * cos : py
    if (!inBox(Math.round(x * 1000) / 1000) || !inBox(Math.round(y * 1000) / 1000)) {
      errors.push(`${where}: passa da caixa ${SKIN_LIMITS.min}..${SKIN_LIMITS.max}`)
      return null
    }
  }
  return shape
}

function parseShapes(raw: unknown, where: string, errors: string[], counter: { n: number }, required = false): SkinShape[] | null {
  if (raw === undefined && !required) return null
  if (!Array.isArray(raw)) { errors.push(`${where}: tem que ser uma lista de formas`); return null }
  counter.n += raw.length
  if (counter.n > SKIN_LIMITS.shapes) return null // o erro do total sai uma vez só
  const out: SkinShape[] = []
  raw.forEach((s, i) => {
    const shape = parseShape(s, `${where}[${i}]`, errors)
    if (shape) out.push(shape)
  })
  return out
}

function parseName(raw: Obj, errors: string[]): string {
  if (typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length > NAME_MAX) { errors.push(`nome vazio ou com mais de ${NAME_MAX} caracteres`); return '' }
  return raw.name.trim()
}

function parseHead(raw: unknown, errors: string[]): Obj | null {
  if (!isObj(raw)) { errors.push('não é um objeto'); return null }
  if (raw.format !== SKIN_FORMAT) { errors.push(`formato ${String(raw.format)} não suportado (só ${SKIN_FORMAT})`); return null }
  if (typeof raw.id !== 'string' || !ID.test(raw.id)) errors.push('id inválido (só a-z, 0-9 e -, até 32)')
  return raw
}

/** Valida um bicho: erro = bicho recusado (skin null), com as mensagens em pt. Campo desconhecido é ignorado */
export function parseSkin(raw: unknown): { skin: NekoSkin | null; errors: string[] } {
  const errors: string[] = []
  const r = parseHead(raw, errors)
  if (!r) return { skin: null, errors }
  const name = parseName(r, errors)
  const author = typeof r.author === 'string' && r.author.trim() ? r.author.trim().slice(0, NAME_MAX) : undefined
  const g = r.gradient
  if (!Array.isArray(g) || g.length !== 2 || !g.every((c) => typeof c === 'string' && HEX.test(c))) errors.push('gradient tem que ser duas cores #RRGGBB')
  const counter = { n: 0 }
  const body = parseShapes(r.body, 'body', errors, counter, true)
  const cheeks = parseShapes(r.cheeks, 'cheeks', errors, counter)
  const faces: Partial<Record<Mood, SkinFace>> = {}
  if (r.faces !== undefined) {
    if (!isObj(r.faces)) errors.push('faces tem que ser um objeto por humor')
    else for (const mood of MOODS) {
      const f = r.faces[mood]
      if (f === undefined) continue
      if (!isObj(f)) { errors.push(`faces.${mood}: não é um rosto`); continue }
      const eyes = parseShapes(f.eyes, `faces.${mood}.eyes`, errors, counter, true)
      const rest = parseShapes(f.rest, `faces.${mood}.rest`, errors, counter)
      if (eyes) faces[mood] = rest ? { eyes, rest } : { eyes }
    }
  }
  if (counter.n > SKIN_LIMITS.shapes) errors.push(`mais de ${SKIN_LIMITS.shapes} formas (${counter.n})`)
  const anchors = {} as Anchors
  if (!isObj(r.anchors)) errors.push('faltam as âncoras (anchors)')
  else for (const a of ANCHORS) {
    const p = r.anchors[a]
    if (!Array.isArray(p) || p.length !== 2 || !p.every((n) => isNum(n) && inBox(n))) errors.push(`âncora ${a} tem que ser [x, y] dentro de ${SKIN_LIMITS.min}..${SKIN_LIMITS.max}`)
    else anchors[a] = [p[0], p[1]]
  }
  if (r.crisp !== undefined && typeof r.crisp !== 'boolean') errors.push('crisp tem que ser true ou false')
  if (errors.length || !body) return { skin: null, errors }
  const skin: NekoSkin = { format: 1, id: r.id as string, name, gradient: [(g as string[])[0], (g as string[])[1]], body, anchors }
  if (author) skin.author = author
  if (cheeks) skin.cheeks = cheeks
  if (Object.keys(faces).length) skin.faces = faces
  if (r.crisp === true) skin.crisp = true
  return { skin, errors }
}

/** Valida um enfeite: { format: 1, id, name, slot, shapes } */
export function parseAccessory(raw: unknown): { accessory: NekoAccessory | null; errors: string[] } {
  const errors: string[] = []
  const r = parseHead(raw, errors)
  if (!r) return { accessory: null, errors }
  const name = parseName(r, errors)
  if (typeof r.slot !== 'string' || !SLOTS.includes(r.slot as AccessorySlot)) errors.push('encaixe (slot) tem que ser head, face ou neck')
  const counter = { n: 0 }
  const shapes = parseShapes(r.shapes, 'shapes', errors, counter, true)
  if (counter.n > SKIN_LIMITS.shapes) errors.push(`mais de ${SKIN_LIMITS.shapes} formas (${counter.n})`)
  if (Array.isArray(r.shapes) && !r.shapes.length) errors.push('enfeite sem formas')
  if (errors.length || !shapes) return { accessory: null, errors }
  return { accessory: { format: 1, id: r.id as string, name, slot: r.slot as AccessorySlot, shapes }, errors }
}
